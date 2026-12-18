"""Score the frozen two-query development pool. All rankings use the same judged union."""
import csv
from hashlib import sha256
import json
import sys
from math import log2
from pathlib import Path
from statistics import mean

ROOT = Path("docs/reliability/g3")
FACETS = {"build": "BRP", "craft": "OELCS"}


def score():
    orders = json.loads((ROOT / "orders.json").read_text())
    queries = orders["queries"]
    with (ROOT / "judgements.csv").open(encoding="utf8") as file:
        rows = list(csv.DictReader(file))
    requested = {q["id"]: q["request"] for q in json.loads(Path("scripts/reliability/cases.json").read_text("utf8"))["queries"]}
    packet = [dict(id=r["query"], request=requested[r["query"]], appid=int(r["appid"])) for r in rows]
    assert sha256(json.dumps(packet, separators=(",", ":")).encode()).hexdigest() == orders["blindSHA256"]
    pairs = [(int(r["gradeA"]), int(r["gradeB"])) for r in rows]
    observed = mean(abs(a-b) for a, b in pairs)
    expected = mean(abs(a-b) for a, _ in pairs for _, b in pairs)
    result = dict(n=len(rows), agree=sum(a == b for a, b in pairs), linearKappa=round(1-observed/expected, 4))
    for r in rows:
        assert all(int(r[k]) in range(4) for k in ("gradeA", "gradeB", "grade"))
        if r["gradeA"] != r["gradeB"]:
            assert r["resolution"]
        else:
            assert r["grade"] == r["gradeA"]
    for k in (10, 20):
        measures = {}
        for name, query in queries.items():
            labels = {int(r["appid"]): r for r in rows if r["query"] == name}
            assert not query["outsidePool"]
            assert set(labels) == set(query["controls"]).union(*query["methods"].values())
            grades = {key: int(r["grade"]) for key, r in labels.items()}
            positives = sum(g >= 2 for g in grades.values())
            def dcg(values):
                return sum((2**grade-1)/log2(i+2) for i, grade in enumerate(values[:k]))
            ideal = dcg(sorted(grades.values(), reverse=True))
            measures[name] = {}
            for method, ids in query["methods"].items():
                assert len(ids) == len(set(ids)) == 20
                hits = [labels[key] for key in ids[:k] if grades[key] >= 2]
                facets = set().union(*(set(r["facetsA"]) & set(r["facetsB"]) for r in hits))
                diversity = [len({r[key] for r in hits})/len(hits) if hits else 0 for key in ("groupA", "groupB")]
                measures[name][method] = [len(hits)/k, dcg([grades[key] for key in ids])/ideal if ideal else None,
                    len(hits)/positives if positives else None, int(bool(hits)),
                    len(facets.intersection(FACETS[name]))/len(FACETS[name]), mean(diversity),
                    sum(key in query["actionable"] for key in ids[:k])/k]
        measures["macro"] = {method: [mean(v) if None not in v else None for v in zip(*(q[method] for q in measures.values()))]
                             for method in queries["build"]["methods"]}
        result[str(k)] = {q: {m: [round(x, 4) if x is not None else None for x in scores] for m, scores in methods.items()}
                          for q, methods in measures.items()}
    return result


def tiers():
    from .relevance import at_k
    with (ROOT / "judgements.csv").open(encoding="utf8") as file:
        labels = {(r["query"], int(r["appid"])): int(r["grade"]) for r in csv.DictReader(file)}
    result = json.loads(Path(".dist/g3-tiers.json").read_text())
    for query, groups in result.items():
        for group in groups.values():
            grades = {k: labels[query, k] for k in group["best"]}
            for method in ("prior", "volume", "best"):
                ids = group[method]
                assert len(ids) == len(grades) == group["n"] and set(ids) == grades.keys()
                group[method] = [at_k(ids, grades, k) for k in (10, 20)]
    return result


if __name__ == "__main__":
    print(json.dumps(tiers() if "--tiers" in sys.argv else score(), indent=2))
