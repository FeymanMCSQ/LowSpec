"""G0 evidence integrity and descriptive comparisons. No release or network calls."""
import argparse
import json
from pathlib import Path
from statistics import median
import subprocess
import sys

from .relevance import CASES, MATRIX, POLICIES, load, pool, sha

EVIDENCE = MATRIX.parent
BASE = "13984c39a024fa756dcd559a1f8a3b920aa7ba94"
FILES = [
    "validation/low-end.json", "validation/gpu-performance-holdout.json",
    "validation/recommendation-cases.json", "tests/hardware-cases.json",
    "scripts/reliability/cases.json", "web/releases/bundle.json", "sources.lock.json",
    "runtime/device-identities.json", "prototype/performance/specifications.json",
    "prototype/performance/reference.v1.json",
]
ARTIFACTS = ["discovery", "gameplay", "hardware", "hardware-ingestion", "sources", "matrix", "timing", "runs"]


def compare(queries, policy, k):
    slots = [q[policy] for q in queries]
    reviews = [n for slate in slots for n in slate["volumes"][:k] if n is not None]
    percent = [n for slate in slots for n in slate["positivePct"][:k] if n is not None]
    return dict(requested=k*len(slots), returned=sum(len(s["appids"][:k]) for s in slots),
                withReviewCounts=len(reviews), under100Reviews=sum(n < 100 for n in reviews),
                medianReviews=median(reviews) if reviews else None,
                withSentiment=len(percent), medianRoundedPositivePct=median(percent) if percent else None,
                overlapWithCurrent=sum(len(set(q[policy]["appids"][:k]) & set(q["current"]["appids"][:k]))
                                       for q in queries))


def summary():
    matrix, cases = load(MATRIX), load(CASES)
    if matrix["casesSha256LF"] != sha(CASES) or cases["holdout"]:
        raise ValueError("G0 uses a fixed development set only")
    profiles, queries = matrix["profiles"], matrix["queries"]
    prompts = pool(matrix, cases)
    if len({q["id"] for q in prompts}) != len(cases["queries"]):
        raise ValueError("Query coverage changed")
    sources = load(EVIDENCE / "sources.json")
    if sources["requirements"]["selectedNamedWindowsMinimum"] != matrix["catalogue"]["windowsMinimum"]:
        raise ValueError("Public and source minimum counts disagree")
    run = load(EVIDENCE / "runs.json")
    if run["observedProduction"] != {**{k: matrix[k] for k in ("snapshot", "bundle", "games", "frontend")},
                                     "revision": BASE}:
        raise ValueError("Production marker differs from the local bundle")
    paths = [*map(Path, FILES), *(Path("docs/reliability/evidence", f"{name}.json") for name in ARTIFACTS)]
    return dict(baseline=BASE, version=cases["version"],
                sha256TextLF={path.as_posix(): sha(path) for path in paths},
                binaryBundleHashes="web/releases/bundle.json",
                profiles=len(profiles),
                bothReferences=sum(set(p["coverage"].values()) == {"estimated"} for p in profiles),
                zeroInclusive=sum(not any(p["counts"][k] for k in ("minimum", "likely", "borderline"))
                                  for p in profiles),
                titleProfilePairs=len(profiles)*matrix["games"],
                partialDecision=sum(p["partialDecision"] for p in profiles),
                partialPositive=sum(p["partialPositive"] for p in profiles),
                queries=len(queries), queryProfile=matrix["queryProfile"],
                pooledQueryAppIds=sum(len(q["items"]) for q in prompts), independentGrades=0,
                rankings={p: dict(top10=compare(queries, p, 10), top20=compare(queries, p, 20),
                                  strictInTop20=sum(q[p]["strict"] for q in queries)) for p in POLICIES})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check the manifest and replay all portable diagnostics")
    parser.add_argument("--quick", action="store_true", help="Check text hashes and summaries only")
    args = parser.parse_args()
    report = summary()
    if not args.check and not args.quick:
        print(json.dumps(report, indent=2))
        return
    if load(EVIDENCE / "baseline.json") != report:
        raise SystemExit("Frozen G0 evidence or input differs")
    print("G0 text hashes and summaries match.", flush=True)
    if args.check:
        subprocess.run([sys.executable, "-m", "scripts.reliability.hardware", "--check"], check=True)
        for script in ("gameplay", "discovery", "matrix"):
            subprocess.run(["node", "--experimental-sqlite", f"scripts/reliability/{script}.mjs", "--check"],
                           check=True)


if __name__ == "__main__":
    main()
