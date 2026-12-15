"""Compare G1a with the immutable G0 tree. No private archives required."""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
import subprocess

from .hardware import FILES, PREFIXES, ROOT, coverage, integrity, text_sha

G0 = "f30bf5a287d317ce7847d9bc51caa00fd84cf63d"
OUT = ROOT / "docs/reliability/g1a"
SOURCES = FILES + ["prototype/performance/host-evidence.json", "prototype/performance/model.mjs",
                   "scripts/reliability/cases.json", "docs/reliability/evidence/matrix.json"]


def require(ok, message):
    if not ok:
        raise ValueError(message)


def original(name):
    return subprocess.check_output(["git", "show", f"{G0}:{name}"], cwd=ROOT)


def unique(items):
    result = dict(items)
    require(len(result) == len(items), "Duplicate JSON key")
    return result


def family(kind, key):
    return next((p for p in PREFIXES[kind] if key == p or key.startswith(p + " ")), "other")


def missing(kind, part):
    if kind == "cpu":
        fields = ["architecture", "cores", "threads", "baseMHz", "maxMHz"]
        na = ["maxMHz"] if part.get("boostStatus") == "inapplicable" else []
    else:
        part = dict(part)
        if "clockMHz" in part:
            # A lower notebook scenario isn't a base clock. The legacy
            # desktop fallback repeated the base when boost was absent.
            base, boost = part.get("advertisedClockMHz", part["clockMHz"])
            part.update(baseMHz=base, maxMHz=None if part.get("boostStatus") == "unknown" else boost)
        fields = ["architecture", "lanes", "baseMHz", "maxMHz", "memory", "vramMiB", "memoryGBps"]
        na = []
        if part.get("memory") == "shared":
            na = ["vramMiB", "memoryGBps"]
            if part.get("executionUnits"):
                na.append("lanes")  # Explicit EUs, no assumed conversion to shader counts.
    return [field for field in fields if not part.get(field) and field not in na], na


def exclusion(kind, key, old, ids, specs):
    prev = old[kind].get(key)
    current = specs[kind].get(key)
    if not prev:
        first = "noSupplement"
    elif kind == "gpu":
        first = "architectureRejected"
    else:
        first = next(f for f in ("architecture", "baseMHz", "maxMHz") if not prev.get(f))
    parts = [current] if kind == "cpu" and current else current or [{}]
    gaps = [missing(kind, part) for part in parts]
    absent = sorted({name for fields, _ in gaps for name in fields})
    na = sorted({name for _, fields in gaps for name in fields})
    source = ids[kind][key]["source"]
    if not current:
        reason = "noUsableFields" if key in specs["unusable"][kind] else "identityOnly"
    elif any(p.get("hostCpu") for p in parts):
        reason = "hostScenarioUnverified"
    elif len(parts) > 1:
        reason = "multipleSourceVariants"
    elif absent:
        missing_fields, _ = gaps[0]
        reason = "missing." + missing_fields[0]
    elif na:
        reason = "noTurboScenario"
    else:
        reason = "comparisonNotValidated"
    require(not current or all(v.get("evidenceOnly") for v in parts), key + " escaped admission guard")
    row = {"kind": kind, "id": key, "family": family(kind, key), "identitySource": source,
           "g0": first, "reason": reason, "newSupplement": bool(current and not prev),
           "missing": absent, "inapplicable": na,
           "architecture": sorted({p["architecture"] for p in parts if p.get("architecture")})}
    if kind == "cpu":
        part = parts[0]
        reported = specs["platforms"].get(key, [])
        row.update(architectureBasis=part.get("architectureBasis") or
                   ("legacy proxy" if part.get("architecture") else None),
                   graphics=ids[kind][key].get("integratedGpu") or
                   ("reportedUnlinked" if any(p["graphics"] for p in reported) else "unknown"),
                   reportedMemory=any(p["memorySupport"] for p in reported))
        if part.get("reportedArchitecture"):
            row["reported"] = part["reportedArchitecture"]
    if len(parts) > 1:
        row["variantMissing"] = [fields for fields, _ in gaps]  # Same order as the specification file.
    return row


def aggregate(kind, rows, before, after, reference):
    families = defaultdict(Counter)
    for row in rows:
        key = row["id"]
        prior = before[kind].get(key, {})
        group = families[row["family"]]
        group["excluded"] += 1
        group["newSupplements"] += row["newSupplement"]
        group["architectureAdded"] += bool(row["architecture"]) and (
            not prior or kind == "cpu" and not prior.get("architecture"))
        group["withoutSupplement"] += key not in after[kind]
        group["unresolvedArchitecture"] += not row["architecture"]
    return {
        "excluded": len(rows), "newSupplements": len(after[kind].keys() - before[kind].keys()),
        "alsoMissingReference": sum(row["newSupplement"] for row in rows),
        "architectureAdded": sum(v["architectureAdded"] for v in families.values()),
        "architectureBasis": Counter(row["architectureBasis"] for row in rows if row.get("architectureBasis")),
        "newOnExistingReference": sorted((after[kind].keys() - before[kind].keys()) & reference[kind].keys()),
        "g0FirstReason": Counter(row["g0"] for row in rows),
        "firstReason": Counter(row["reason"] for row in rows),
        "missingOnAnyVariant": Counter(k for row in rows for k in row["missing"]),
        "missingOnEveryVariant": Counter(k for row in rows for k in row["missing"]
                                         if all(k in fields for fields in row.get("variantMissing", []))),
        "inapplicable": Counter(k for row in rows for k in row["inapplicable"]),
        "architectureSets": Counter("|".join(row["architecture"]) or "unresolved" for row in rows),
        "byFirstMatchingIdPrefix": families,
    }


def compare():
    old_ids, old, ref = (json.loads(original(f), object_pairs_hook=unique) for f in FILES)
    ids, specs, result = (json.loads((ROOT / f).read_bytes(), object_pairs_hook=unique) for f in FILES)
    hashes = {f: text_sha(ROOT / f) for f in SOURCES}
    for f in SOURCES[4:]:
        require(hashlib.sha256(original(f)).hexdigest() == hashes[f], f"Unexpected delta in {f}")
    delta = {k for k in ref if result.get(k) != ref[k]}
    require(delta == {"inputSHA256"} and ref.keys() == result.keys(), f"Reference changed: {delta}")
    require(result["inputSHA256"] == {**ref["inputSHA256"], "specifications.json": hashes[FILES[1]]},
            "Unexpected reference input change")
    checks = integrity(result, specs)
    require(checks["builderMatchesExceptInputHashes"] and all(checks["inputShaMatchesLFOrCRLF"].values())
            and not checks["supplementalWithoutSources"], "Generation or attribution mismatch")
    resolution = json.loads(subprocess.check_output(["node", "scripts/reliability/hardware-resolution.mjs"], cwd=ROOT))
    previous = json.loads(original("docs/reliability/evidence/hardware.json"))["resolution"]
    for name in ["cpuBounds", "normalization", "syntheticReports", "customerExtendedProfile"]:
        require(resolution[name] == previous[name], "Unexpected change to " + name)
    summary = {"schema": "G1a-1", "baseline": G0, "sha256LF": hashes, "pinnedInputs": ids["provenance"]["inputs"],
               "modelChange": sorted(delta), "integrity": checks, "normalization": resolution["normalization"],
               "bounds": resolution["cpuBounds"], "selectors": [previous["selector"], resolution["selector"]],
               "cpuVariantIds": specs["cpuVariantIds"]}
    all_rows = []
    for kind, total in [("cpu", 1553), ("gpu", 608)]:
        require(ids[kind].keys() == old_ids[kind].keys() and specs[kind].keys() >= old[kind].keys(),
                "Lost identities or specifications")
        for key, prior in old_ids[kind].items():
            current = ids[kind][key]
            if prior != current:
                require(kind == "cpu" and "integratedGpu" not in prior and
                        current.get("integratedGpu") in ids["gpu"].keys() | ref["gpu"].keys() and
                        current == {**prior, "integratedGpu": current["integratedGpu"]}, "Unexpected ID edit " + key)
        rows = [exclusion(kind, k, old, ids, specs) for k in sorted(ids[kind].keys() - ref[kind].keys())]
        require(len(rows) == total, f"Unexpected {kind} cohort")
        all_rows.extend(rows)
        summary[kind] = {
            "before": coverage(kind, old_ids[kind], old[kind], ref[kind]),
            "after": coverage(kind, ids[kind], specs[kind], result[kind]),
            "recovery": aggregate(kind, rows, old, specs, result),
        }
    platforms = specs["platforms"]
    graphics = {k for k, group in platforms.items() if any(part["graphics"] for part in group)}
    summary["platforms"] = {
        "reportedMemorySupport": sum(any(p["memorySupport"] for p in group) for group in platforms.values()),
        "reportedGraphics": len(graphics),
        "unlinkedBeforeAfter": [sum("integratedGpu" not in devices["cpu"][k] for k in graphics)
                                 for devices in (old_ids, ids)],
        "newLinks": {k: v["integratedGpu"] for k, v in ids["cpu"].items() if v != old_ids["cpu"][k]},
        "hostEvidence": {v["hostCpu"]: k for k, parts in specs["gpu"].items() for v in parts if "hostCpu" in v},
    }
    summary["chart"] = {
        "superseded": {k: p["supersededTechAPI"] for k, p in specs["cpu"].items() if "supersededTechAPI" in p},
        "recoveredFields": Counter(field for p in specs["cpu"].values() for field in p.get("chartFields", [])),
    }
    matrix = json.loads((ROOT / SOURCES[-1]).read_bytes())
    def applicable(profile, data):
        return [kind for kind in ("cpu", "gpu") if profile[kind] in data[kind] and
                (kind == "cpu" or any(v.get("hostCpu", profile["cpu"]) == profile["cpu"]
                                     for v in data[kind][profile[kind]]))]

    summary["panel"] = [{
        "id": p["id"], "cpu": p["cpu"], "gpu": p["gpu"],
        "supplementsBeforeAfter": [applicable(p, data) for data in [old, specs]],
        "pairedBeforeAfter": [all(p[kind] in data[kind] for kind in ("cpu", "gpu")) for data in [ref, result]],
        "hostEvidence": summary["platforms"]["hostEvidence"].get(p["cpu"]) == p["gpu"],
    } for p in matrix["profiles"]]
    return summary, all_rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--check", action="store_true")
    action.add_argument("--write", action="store_true")
    args = parser.parse_args()
    summary, rows = compare()
    ledger = "".join(json.dumps(r, sort_keys=True, separators=(",", ":")) + "\n" for r in rows)
    summary["ledgerSha256LF"] = hashlib.sha256(ledger.encode()).hexdigest()
    for file, content in [("exclusions.jsonl", ledger),
                          ("hardware-summary.json", json.dumps(summary, sort_keys=True, indent=2) + "\n")]:
        if args.write:
            (OUT / file).write_text(content, encoding="utf-8", newline="\n")
        else:
            require((OUT / file).read_text(encoding="utf-8") == content, "Stale " + file)
    print(f"{len(rows)} unique exclusions, unchanged comparison model, reference inputs verified.")


if __name__ == "__main__":
    main()
