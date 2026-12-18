"""Create an order-blind development pool, or score complete adjudicated labels."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
from statistics import mean
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from .frozen import G0, ROOT, original

POLICIES = ("current", "sentiment", "volume")
HERE = Path(__file__).resolve().parent
CASES = HERE / "cases.json"
MATRIX = HERE.parents[1] / "docs/reliability/evidence/matrix.json"


def sha(path):
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def nomination_pools(matrix, template):
    """Reconstruct the complete eligible sets and enforce additional prompt constraints."""
    hashes = load(MATRIX.with_name("baseline.json"))["sha256TextLF"]
    if (matrix != load(MATRIX) or sha(MATRIX) != hashes["docs/reliability/evidence/matrix.json"]
            or template["matrixSha256LF"] != sha(MATRIX)
            or sha(CASES) != matrix["casesSha256LF"]):
        raise ValueError("Additional nominations require the frozen G0 matrix and cases")
    # Current estimates change Best membership. Use the frozen query modules
    # against the verified release bundle and retain the original pool digest.
    (ROOT / ".dist").mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="eligible-", dir=ROOT / ".dist") as target:
        original(G0, Path(target))
        # G3 repacks the discovery index. Verify the actual historical bundle
        # with its own preparation inputs, manifest and approval guards.
        archive = Path(target) / "g0.zip"
        subprocess.run(["git", "archive", "--format=zip", "-0", "-o", str(archive), G0,
                        "scripts/release-bundle.mjs", "web/release-database.mjs", "web/releases",
                        "steam_pipeline", "prototype/prepare_metadata.py", "prototype/game-metadata.sql",
                        "prototype/discovery-schema.sql", "web/export_catalogue.py", "web/export_game_media.py",
                        "web/schema.sql", "web/full-discovery.sql", "web/genre_index.py"], cwd=ROOT, check=True)
        with ZipFile(archive) as source:
            source.extractall(target)
        data = json.loads(subprocess.check_output(
            ["node", "--experimental-sqlite", str(HERE / "eligible.mjs"), target]))
    eligible = {key: set(ids) for key, ids in data["pools"].items()}
    # The Worker could not filter release years in G0. Keep its original returned
    # items for judging, but require confirmed 2020+ dates on new Horror nominations.
    eligible["scare"] = {appid for appid in eligible["scare"]
                         if recent_release(data["horrorDates"].get(str(appid)))}
    return eligible


def recent_release(date):
    years = re.findall(r"\b(?:19|20)\d{2}\b", date or "")
    return len(years) == 1 and int(years[0]) >= 2020


def pool(matrix, cases):
    prompts = {q["id"]: q["request"] for q in cases["queries"]}
    result = []
    for query in matrix["queries"]:
        key = query["id"]
        ids = set()
        for policy in POLICIES:
            ranked = query[policy]["appids"]
            if len(set(ranked)) != len(ranked) or len(ranked) != min(query["eligible"], 20):
                raise ValueError("Duplicate or missing result in " + key)
            ids.update(ranked)
        # Hash ordering prevents exposing rank, system identity or popularity.
        order = sorted(ids, key=lambda appid: hashlib.sha256(f"{key}/{appid}".encode()).digest())
        result.append(dict(id=key, request=prompts[key],
                           items=[dict(appid=x, grade=None) for x in order]))
    return result


def at_k(ids, grades, k):
    def dcg(values):
        return sum((2**grade - 1) / math.log2(i+2) for i, grade in enumerate(values[:k]))
    observed = [grades[appid] for appid in ids[:k]]
    hits = sum(grade >= 2 for grade in observed)
    relevant = sum(grade >= 2 for grade in grades.values())
    gain, ideal = dcg(observed), dcg(sorted(grades.values(), reverse=True))
    return dict(k=k, returned=len(observed), hits=hits, precision=hits/k,
                relevantInPool=relevant, poolRecall=hits/relevant if relevant else None,
                dcg=gain, idealDcg=ideal, ndcg=gain/ideal if ideal else None)


def score(matrix, template, labels):
    if (labels.get("matrixSha256LF") != template["matrixSha256LF"]
            or labels.get("split") != "development" or not labels.get("adjudication")):
        raise ValueError("Need the frozen development pool and adjudication record")
    queries = {q["id"]: q for q in labels["queries"]}
    if len(queries) != len(labels["queries"]) or set(queries) != {q["id"] for q in template["queries"]}:
        raise ValueError("Duplicate or missing query")
    runs = []
    eligible = None
    for query, entry in zip(matrix["queries"], template["queries"], strict=True):
        q = queries[entry["id"]]
        grades = {item["appid"]: item["grade"] for item in q["items"]}
        expected = {appid for policy in POLICIES for appid in query[policy]["appids"]}
        if entry["id"] != query["id"] or {item["appid"] for item in entry["items"]} != expected:
            raise ValueError("Template differs from the frozen pool")
        if (q["request"] != entry["request"] or len(grades) != len(q["items"]) or not expected <= grades.keys()
                or any(type(i) is not int or i <= 0 or type(g) is not int or g not in range(4)
                       for i, g in grades.items())):
            raise ValueError("Changed prompt, duplicate, unjudged or invalid label for " + entry["id"])
        added = grades.keys() - expected
        if added:
            if eligible is None:
                eligible = nomination_pools(matrix, template)
            invalid = added - eligible[entry["id"]]
            if invalid:
                raise ValueError(f"Ineligible AppID {min(invalid)} for {entry['id']}")
        for policy in POLICIES:
            for k in (10, 20):
                runs.append(dict(query=entry["id"], policy=policy,
                                 **at_k(query[policy]["appids"], grades, k)))
    aggregate = []
    for policy in POLICIES:
        for k in (10, 20):
            rows = [r for r in runs if r["policy"] == policy and r["k"] == k]
            summary = dict(policy=policy, k=k, n=len(rows), zeroHits=sum(not r["hits"] for r in rows))
            for key in ("precision", "ndcg", "poolRecall"):
                defined = [r[key] for r in rows if r[key] is not None]
                summary[key] = dict(n=len(defined), mean=mean(defined) if defined else None)
            aggregate.append(summary)
    return dict(split="development", matrixSha256LF=template["matrixSha256LF"], runs=runs, macro=aggregate)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--score", type=Path, help="Path to an adjudicated copy of the JSON template")
    args = parser.parse_args()
    matrix = load(MATRIX)
    if matrix["casesSha256LF"] != sha(CASES):
        raise ValueError("Case version mismatch")
    template = dict(split="development", matrixSha256LF=sha(MATRIX), adjudication=None,
                    queries=pool(matrix, load(CASES)))
    if args.score:
        report = score(matrix, template, load(args.score))
        report["labelsSha256LF"] = sha(args.score)
    else:
        report = template
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
