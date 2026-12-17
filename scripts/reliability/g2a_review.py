"""Bounded G2a re-audit. Keep private annotations and row-level predictions off Git."""
import argparse
from collections import Counter, defaultdict
from io import BytesIO
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from steam_pipeline.normalize import analyse, parse_primary, parse_requirements, requirement_fields
from steam_pipeline.reconcile import resolve
from .g2a import G0, G1B, git, historical, score, simple, tuples, verify
from .g2a_private import readonly
from .g2a_sample import HASH, PRIVATE, PUBLIC

PREVIOUS = "2d7f119459adf24fcd5847ca61bcec83452d84be"
CANDIDATE = "684c51a8a6f7e9700467a0a049e4e5650adcd27c"
HERE = Path(__file__).parent
FILES = ["sample", "key", "A", "B", "adjudicated"]


def write(path, data):
    with path.open("x", encoding="utf8", newline="\n") as dest:
        json.dump(data, dest, indent=2, sort_keys=True)
        dest.write("\n")


def node(name, inputs):
    return json.loads(subprocess.check_output(["node", "--experimental-sqlite", str(HERE / name)],
                                              input=json.dumps(inputs).encode()))


def previous(texts):
    archive = git("archive", "--format=zip", PREVIOUS, "steam_pipeline", "runtime/hardware-rules.json")
    with TemporaryDirectory() as directory, ZipFile(BytesIO(archive)) as source:
        source.extractall(directory)
        replay = ("import json,sys; from steam_pipeline.normalize import analyse; "
                  "print(json.dumps([analyse(t) for t in json.load(sys.stdin)]))")
        return json.loads(subprocess.check_output([sys.executable, "-X", "utf8", "-c", replay],
                          cwd=directory, input=json.dumps(texts).encode()))


def controls():
    original = score()
    cases = json.loads((HERE / "g2a-mixed.json").read_bytes())
    texts = [c[1] for c in cases]
    methods = {"g0AndG1b": historical(cases), "previous": [p for p, _ in previous(texts)],
               "corrected": [parse_requirements(t) for t in texts]}
    results = {}
    for method, parsed in methods.items():
        inputs = [dict(input=p, probe=probe, field=expected[0][:3])
                  for p, (_, _, expected, probe) in zip(parsed, cases, strict=True)]
        outcomes = node("g2a-mixed.mjs", inputs)
        counts, errors = Counter(), {}
        for (key, _, expected, probe), p, out in zip(cases, parsed, outcomes, strict=True):
            actual = tuples(p)
            target = "compatible" if probe == "pass" else "incompatible"
            counts.update(exact=int(actual == set(expected)), correctOutcome=int(target == out["status"]),
                          falseCompatible=int(probe != "pass" and out["status"] == "compatible"))
            if actual != set(expected) or out["status"] != target:
                errors[key] = dict(missing=sorted(set(expected)-actual), spurious=sorted(actual-set(expected)), **out)
        results[method] = dict(counts=counts, errors=errors)
    if results["corrected"]["errors"] or original["methods"]["candidate"]["exact"] != original["cases"]:
        raise ValueError("Development regression")
    return dict(original=original["methods"], mixed=results, probes=len(cases), distinct=len(set(texts)))


def clocks():
    result = {}
    for appid, profile in [(3834260, "gtx8"), (2650750, "polaris")]:
        with sqlite3.connect(readonly(Path(".dist/g2a-reviewed.sqlite")), uri=True) as db:
            [(text,)] = db.execute("""SELECT display_text FROM requirement_text WHERE appid=?
                        AND platform='windows' AND tier='minimum'""", (appid,)).fetchall()
        cpu = requirement_fields(text)[0]["cpu"]
        swapped = "CPU: " + " | ".join(reversed(cpu.split(" | ")))
        parsed = parse_requirements(text)
        if parsed != previous([text])[0][0] or parse_requirements(swapped)["cpu"] != parsed["cpu"]:
            raise ValueError("Named alternatives changed")
        old = parse_primary(text)["cpu"]["options"][0]
        reverse = parse_primary(swapped)["cpu"]["options"][0]
        rows = []
        for path in ("web/releases/catalogue.sqlite", ".dist/g2a-reviewed-serving.sqlite"):
            with sqlite3.connect(readonly(Path(path)), uri=True) as db:
                db.row_factory = sqlite3.Row
                row = dict(db.execute("""SELECT r.* FROM requirement_groups r JOIN discovery_titles
                                        USING(group_id) WHERE appid=?""", (appid,)).fetchone())
                rows.append(row)
        if json.loads(rows[0]["cpu"]) != parse_primary(text)["cpu"] or any(
                (json.loads(rows[1][k]) if k in ("cpu", "gpu") else rows[1][k]) != parsed[k]
                for k in ("cpu", "gpu", "ram_mib", "gpu_vram_condition", "extra_hardware_conditions")):
            raise ValueError("Clock replay input drift")
        before, after = node("g2a-review.mjs", [dict(profile=profile, input=r) for r in rows])
        result[profile] = dict(before=before, after=after, legacyOrderSensitive=old["clock_mhz"] != reverse["clock_mhz"],
                               correctedOrderInvariant=True, namedOptions=len(parsed["cpu"]), sameAsPrevious=True)
    return result


def selected(rows):
    choice = resolve(rows)[0]
    return next(p for key, p, _ in rows if key == choice)


def predictions(sample):
    texts = [r["sources"][0]["text"] for r in sample]
    old = iter(previous([s["text"] for r in sample for s in r["sources"]]))
    result = {"simpleRam": [simple(t) for t in texts], "g0AndG1b": historical(list(enumerate(texts))),
              "previous": [], "correctedPrimary": [], "corrected": []}
    for r in sample:
        prior = [(s["source"], *next(old)) for s in r["sources"]]
        current = [(s["source"], *analyse(s["text"])) for s in r["sources"]]
        result["previous"].append(selected(prior))
        result["correctedPrimary"].append(current[0][1])
        result["corrected"].append(selected(current))
    return result


def mandatory(label):
    return [set(t["tuples"]) for t in label["labels"] if not t["source"] and t["force"] == "mandatory"]


def measure(sample, labels, parsed):
    hard = node("g2a-review.mjs", [dict(input=p, field=r["field"]) for r, p in zip(sample, parsed, strict=True)])
    totals, groups, errors = Counter(), defaultdict(Counter), {}
    exact = []
    for r, label, p, failure in zip(sample, labels, parsed, hard, strict=True):
        clauses = mandatory(label)
        expected = set().union(*clauses)
        actual = {v for v in tuples(p) if v.startswith("ram_mib=" if r["field"] == "ram" else r["field"]+".")}
        probe = label["probe"]
        mixed = any(not t["source"] and t["force"] != "mandatory" for t in label["labels"])
        extra, missing = actual-expected, expected-actual
        exact.append(expected == actual)
        counts = dict(fields=1, exact=int(exact[-1]), correct=len(actual & expected), labelled=len(expected),
                      extracted=len(actual), spurious=len(extra), missing=len(missing), clauses=len(clauses),
                      matchedClauses=sum(c <= actual and not extra for c in clauses))
        groups[r["field"]].update(counts)
        totals.update(counts)
        totals.update(confirmed=int(probe=="fail"), missed=int(probe=="fail" and not failure),
                      nonmandatoryControls=int(probe=="safe" and mixed),
                      falseHard=int(probe=="safe" and mixed and failure),
                      metControls=int(probe=="safe" and not mixed),
                      falseHardMet=int(probe=="safe" and not mixed and failure),
                      indeterminate=int(probe=="unknown"), indeterminateHard=int(probe=="unknown" and failure))
        if missing or extra or failure != (probe == "fail"):
            errors[r["id"]] = dict(missing=sorted(missing), extra=sorted(extra), hard=failure)
    return dict(totals=totals, byField=groups), exact, errors


def seal():
    hashes = {n: HASH((PRIVATE / (n+".json")).read_bytes()) for n in FILES}
    code = {f.name: HASH(f.read_bytes().replace(b"\r\n", b"\n"))
            for f in [Path(__file__), HERE/"g2a-review.mjs", HERE/"g2a.py", HERE/"g2a_sample.py"]}
    if hashes["sample"] != json.loads((PUBLIC/"sample.json").read_bytes())["sha256"]:
        raise ValueError("Sample mismatch")
    return dict(g0=G0, g1b=G1B, previous=PREVIOUS, candidate=CANDIDATE, privateSHA256=hashes, codeLF=code,
                reviewers="Two isolated AI annotations. Implementer adjudication before predictions.",
                adjudication=json.loads((PRIVATE/"adjudicated.json").read_bytes())["decisions"],
                unit="Primary target field per game. One mandatory tuple per branch, attribute and value.",
                clause="All mandatory tuples for that clause, correct branch and no spurious target constraints.",
                controls="Safe probes split by presence of optional or unresolved clauses. Unknown excluded.",
                support="Report all counts descriptively. No population or acceptance threshold inferred.")


def protocol():
    dest = PUBLIC / "protocol.json"
    if dest.exists() or (PRIVATE/"errors.json").exists() or seal() != json.loads((PUBLIC/"seal.json").read_bytes()):
        raise ValueError("Previously scored or changed inputs")
    sample, _, a, b, final = [json.loads((PRIVATE/(n+".json")).read_bytes()) for n in FILES]
    agreement = Counter()
    for r, x, y, label in zip(sample, a, b, final["rows"], strict=True):
        if not r["id"] == x["id"] == y["id"] == label["id"]:
            raise ValueError("Annotation order")
        agreement.update(probe=int(x["probe"] == y["probe"]),
                         mandatoryField=int(set().union(*mandatory(x)) == set().union(*mandatory(y))))
    metrics, exact, errors = {}, {}, {}
    for method, data in predictions(sample).items():
        metrics[method], exact[method], errors[method] = measure(sample, final["rows"], data)
    paired = {}
    for name, baseline in exact.items():
        pairs = list(zip(baseline, exact["corrected"], strict=True))
        paired[name] = dict(gained=pairs.count((False, True)), lost=pairs.count((True, False)))
    write(PRIVATE/"errors.json", errors)
    write(dest, dict(fields=len(sample), reviewerAgreement=agreement, methods=metrics,
                     correctedExactVs=paired, privateErrorsSHA256=HASH((PRIVATE/"errors.json").read_bytes())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("task", choices=["controls", "clocks", "seal", "protocol"])
    task = parser.parse_args().task
    verify()
    if git("diff", "--name-only", CANDIDATE, "--", "steam_pipeline", "runtime", "web/releases/bundle.json"):
        raise ValueError("Candidate drift")
    if task == "protocol":
        protocol()
    else:
        result = {"controls": controls, "clocks": clocks, "seal": seal}[task]()
        path = PUBLIC / (task+".json")
        if not path.exists():
            write(path, result)
        elif json.loads(path.read_bytes()) != result:
            raise ValueError("Evidence drift")
        print(task, HASH(path.read_bytes()))
