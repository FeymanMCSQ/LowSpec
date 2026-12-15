"""Replay the G1b development cohorts. No held-out files are read."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from prototype.performance import build
from .hardware import FILES, ROOT, coverage, integrity, text_sha
from .frozen import G0, G1A, MODULES, original

OUT = ROOT / "docs/reliability/g1b"


def read(path):
    return json.loads(path.read_bytes())


def run(command, *args):
    value = subprocess.check_output(["node", "--experimental-sqlite", "scripts/reliability/" + command + ".mjs",
                                     *args], cwd=ROOT)
    return json.loads(value)


def audit(prior):
    ids, specs, ref = [read(ROOT / name) for name in FILES]
    old_ids, old_specs, before = [read(prior / name) for name in FILES]
    if ids != old_ids or specs != old_specs or ref != build.build():
        raise ValueError("Unexpected change to G1a inputs or stale generated reference")
    checks = integrity(ref, specs)
    if not checks["builderMatchesExceptInputHashes"] or checks["cpuInvalidClockPairs"] or checks["gpuInvalidClockOrMemoryRangesIncludingHosts"]:
        raise ValueError("Invalid reference")
    result = {"g0": G0, "prior": G1A, "version": ref["version"], "integrity": checks,
              "hashesLF": {p: text_sha(ROOT / p) for p in MODULES + [
                  "prototype/public/host-graphics.mjs", "prototype/public/hardware-ui.mjs",
                  "prototype/public/app.mjs", "prototype/public/game.mjs", "web/worker.mjs", "prototype/performance/build.py",
                  "prototype/performance/admission.py", "scripts/reliability/cases.json"]}}
    ledger = [json.loads(line) for line in (OUT.parent / "g1a/exclusions.jsonl").read_text().splitlines()]
    for kind in ("cpu", "gpu"):
        added = ref[kind].keys() - before[kind].keys()
        if before[kind].keys() - ref[kind].keys():
            raise ValueError("Lost references")
        records = {}
        for key in sorted(added):
            part = ref[kind][key]
            if kind == "cpu":
                records[key] = part["sourceAdmission"]
            else:
                records[key] = "hostOnly" if part.get("hostOnly") else part["variants"][0]["sourceAdmission"]
        remaining = [r for r in ledger if r["kind"] == kind and r["id"] not in records]
        result[kind] = {
            "before": coverage(kind, ids[kind], specs[kind], before[kind]),
            "after": coverage(kind, ids[kind], specs[kind], ref[kind]),
            "added": records, "byMethod": Counter(records.values()),
            "remainingByG1aReason": Counter(r["reason"] for r in remaining),
            "remainingByFamily": Counter(r["family"] for r in remaining),
            "remainingFromComparisonNotValidated": sorted(r["id"] for r in remaining if r["reason"] == "comparisonNotValidated"),
        }
        for key, part in before[kind].items():
            new = ref[kind][key]
            if key == "intel uhd graphics 620":
                new = {**new, "hosts": {k: v for k, v in new["hosts"].items() if k != "intel core i5-8265u"}}
            if part != new:
                raise ValueError("Unexpected legacy change " + key)
    result["hostOnly"] = {k: list(v["hosts"]) for k, v in ref["gpu"].items() if v.get("hostOnly")}
    result["resolution"] = run("hardware-resolution")
    frozen = read(OUT.parent / "g1a/hardware-summary.json")
    if result["resolution"]["normalization"] != frozen["normalization"]:
        raise ValueError("New identity collision")
    result["g1aLedgerSha256LF"] = text_sha(OUT.parent / "g1a/exclusions.jsonl")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    parser.add_argument("--only", choices=["hardware", "ranges", "panel", "benchmarks", "customers", "gameplay"])
    parser.add_argument("--rendering", type=Path, help="Optional authorised private Steam SQLite snapshot")
    args = parser.parse_args()

    def emit(name, data):
        path = OUT / (name + ".json")
        if args.write:
            path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
        elif read(path) != data:
            raise ValueError(f"G1b replay differs in {name}")
        print(name, text_sha(path), flush=True)

    (ROOT / ".dist").mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="g1b-", dir=ROOT / ".dist") as directory:
        root = Path(directory)
        original(G0, root / "g0")
        original(G1A, root / "g1a")
        original(G1A, root / "bounds")
        # Isolate model logic on the old numerical data and host mappings.
        model = "prototype/performance/model.mjs"
        (root / "bounds" / model).write_bytes((ROOT / model).read_bytes())
        if args.only in (None, "hardware"):
            emit("hardware", audit(root / "g1a"))
        if args.only in (None, "ranges"):
            emit("ranges", run("ranges"))
        if args.only in (None, "benchmarks"):
            emit("benchmarks", run("g1b-benchmarks", directory))
            if args.rendering:
                marker = read(ROOT / "web/releases/bundle.json")
                expected = read(ROOT / f"web/releases/{marker['snapshot']}-compatibility.json")["steam_sha256"]
                with args.rendering.open("rb") as file:
                    digest = sha256()
                    for piece in iter(lambda: file.read(1024 * 1024), b""):
                        digest.update(piece)
                if digest.hexdigest() != expected:
                    raise ValueError("Unexpected rendering benchmark input")
                emit("rendering", run("g1b-benchmarks", directory, str(args.rendering.resolve())))
        if args.only in (None, "customers"):
            emit("C001", run("discovery"))
            emit("C002", run("customer-c002"))
        if args.only in (None, "gameplay"):
            emit("gameplay", run("gameplay"))
            emit("gameplay-transitions", run("gameplay", "--cases", "--compare"))
        if args.only in (None, "panel"):
            emit("panel", run("g1b-panel", directory))


if __name__ == "__main__":
    main()
