"""Offline G0 coverage from committed files, or optional pinned local originals.

python -m scripts.reliability.hardware --check
python -m scripts.reliability.hardware --raw --check
Replace --check with --write only when creating a versioned baseline.
"""

import argparse
from collections import Counter, defaultdict
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile

from prototype.performance import build, import_catalogue as importer

ROOT = Path(__file__).resolve().parents[2]
FILES = ["runtime/device-identities.json", "prototype/performance/specifications.json",
         "prototype/performance/reference.v1.json"]
CPU, GPU = "amd ryzen 5 9600x", "amd radeon graphics 128sp"
PREFIXES = {
    "cpu": ("intel core ultra", "intel core 2", "intel core", "intel pentium", "intel celeron",
            "intel atom", "amd ryzen", "amd phenom", "amd athlon"),
    "gpu": ("intel hd", "intel uhd", "intel iris", "intel arc", "amd radeon vega", "amd radeon rx",
            "amd radeon hd", "amd radeon", "nvidia geforce", "nvidia gtx", "nvidia gt", "nvidia rtx"),
}


def text_sha(path):
    # Cross-platform comparison of tracked text under core.autocrlf.
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def coverage(kind, identities, specs, references):
    def count(keys):
        return {"identities": len(keys), "withSupplement": len(keys & specs.keys()),
                "withReference": len(keys & references.keys())}

    families = defaultdict(set)
    for key in identities:
        prefix = next((p for p in PREFIXES[kind] if key == p or key.startswith(p + " ")), "other")
        families[prefix].add(key)
    missing = identities.keys() - references.keys()
    unmodelled = missing & specs.keys()
    return {
        **count(identities.keys()),
        "referencesIncludingNonIdentities": len(references),
        "supplementsOutsideIdentities": len(specs.keys() - identities.keys()),
        "referenceOnlyIds": sorted(references.keys() - identities.keys()),
        "missingReference": len(missing),
        "missingWithSupplement": len(unmodelled),
        "missingWithoutSupplement": len(missing - specs.keys()),
        "missingWithoutSupplementByIdentitySource": Counter(identities[k]["source"] for k in missing - specs.keys()),
        "byFirstMatchingIdPrefix": {prefix: count(keys) for prefix, keys in families.items()},
    }


def cpu_gaps(specs, refs):
    def missing_fields(part):
        absent = []
        if part.get("architecture") not in build.CPU_ARCHITECTURES:
            absent.append("architecture")
        absent.extend(field for field in ("baseMHz", "maxMHz") if not part.get(field))
        return "+".join(absent) or "other"

    combinations = Counter(missing_fields(specs[k]) for k in specs.keys() - refs.keys())
    return {
        "missingFieldsTogether": combinations,
        "missingByFirstBlocker": Counter({
            blocker: sum(n for fields, n in combinations.items() if fields.split("+")[0] == blocker)
            for blocker in ("architecture", "baseMHz", "maxMHz", "other")
        }),
        "zen5Importer": "zen 5" in importer.ARCH,
        "zen5Builder": "zen5" in build.CPU_ARCHITECTURES,
    }


def integrity(reference, specs):
    """Check internal consistency, not truth or transfer to games."""
    regenerated = build.build()
    included_inputs = reference["inputSHA256"]
    hash_matches = {}
    for name, expected in included_inputs.items():
        data = (build.DIRECTORY / name).read_bytes().replace(b"\r\n", b"\n")
        hash_matches[name] = expected in {
            hashlib.sha256(data).hexdigest(), hashlib.sha256(data.replace(b"\n", b"\r\n")).hexdigest()
        }
    regenerated["inputSHA256"] = included_inputs  # input checks reported separately
    cpus = list(reference["cpu"].values())
    gpus = list(reference["gpu"].values())
    variants = [v for part in gpus for v in part.get("variants", [])]
    hosts = [v for part in gpus for v in part.get("hosts", {}).values()]
    parts = cpus + variants + hosts
    supplemental = list(specs["cpu"].values()) + [v for rows in specs["gpu"].values() for v in rows]
    anchors = {id for cpu in cpus for id in cpu["derived"]["architectureAnchors"]}
    held = {id for id, cpu in reference["cpu"].items()
            if cpu["measured"].get("integerThroughput", {}).get("split") == "heldout"}
    return {
        "builderMatchesExceptInputHashes": regenerated == reference,
        "inputShaMatchesLFOrCRLF": hash_matches,
        "cpuReferenceCount": len(cpus),
        "cpuModelStatus": Counter(part["derived"]["status"] for part in cpus),
        "cpuWithoutArchitectureAnchors": sum(not part["derived"]["architectureAnchors"] for part in cpus),
        "cpuCalibration": {"trainingIds": len(anchors), "heldOutIds": len(held), "sharedIds": len(held & anchors)},
        "cpuInvalidClockPairs": sum(not (0 < p["baseMHz"] <= (
            p["baseMHz"] if p.get("boostStatus") == "inapplicable" and "maxMHz" not in p
            else p.get("maxMHz", 0))) for p in cpus),
        "gpuVariantCount": len(variants), "hostOverrideCount": len(hosts),
        "gpuVariantMemory": Counter(v["memory"] for v in variants),
        "gpuInvalidClockOrMemoryRangesIncludingHosts": sum(
            not ((v["clockMHz"][0] is None or 0 < v["clockMHz"][0] <= v["clockMHz"][1])
                 and v["clockMHz"][1] > 0 and 0 < v["derived"]["bandwidth"][0] <= v["derived"]["bandwidth"][1]
                 and v.get("vramMiB", 1) > 0) for v in variants + hosts),
        "partsIncludingHosts": len(parts), "withoutSources": sum(not row.get("sources") for row in parts),
        "supplementalParts": len(supplemental),
        "supplementalWithoutSources": sum(not row.get("sources") for row in supplemental),
    }


def portable(identities, specs, reference):
    resolver = Path(__file__).with_name("hardware-resolution.mjs")
    resolved = json.loads(subprocess.check_output(["node", str(resolver)], cwd=ROOT))
    report = {
        "schema": "G0-hardware-v1", "model": reference["version"],
        "scope": "Exact identity IDs, unweighted. Supplemental coverage excludes hand tables. Families are ID prefixes.",
        "sha256LF": {name: text_sha(ROOT / name) for name in FILES + ["tests/hardware-cases.json"]},
        "provenance": identities["provenance"],
        "sameProvenance": identities["provenance"] == specs["provenance"] == reference["licensing"]["supplementalSpecifications"],
        "integrity": integrity(reference, specs),
        "resolution": resolved,
        "customer": {},
    }
    for kind, key in [("cpu", CPU), ("gpu", GPU)]:
        report[kind] = coverage(kind, identities[kind], specs[kind], reference[kind])
        report["customer"][kind] = {
            "id": key, "identitySource": identities[kind][key]["source"],
            "supplement": key in specs[kind], "reference": key in reference[kind],
        }
    report["customer"]["cpu"]["linkedGpu"] = identities["cpu"][CPU].get("integratedGpu")
    report["cpu"].update(cpu_gaps(specs["cpu"], reference["cpu"]))
    links = [row["integratedGpu"] for row in identities["cpu"].values() if row.get("integratedGpu")]
    report["cpu"]["identityLinks"] = {"linked": len(links), "gpuWithReference": sum(g in reference["gpu"] for g in links)}
    report["gpu"]["unmodelledByArchitectureSet"] = Counter(
        " | ".join(sorted({v.get("architecture", "unresolved") for v in specs["gpu"][gpu]}))
        for gpu in specs["gpu"].keys() - reference["gpu"].keys()
    )
    return report


def raw(identities, specs, reference):
    """Describe evidence upstream of the importer, grouped by joined ID.

    Count overlapping raw signals without recreating variant selection or
    interpreting ambiguous architecture and integrated-graphics strings.
    """
    files = {"techapi": "source-tech-pinned.zip", "bottleneck": "source-cpu", "video": "source-video.json"}
    pinned = identities["provenance"]["inputs"]
    originals = {}
    for name, filename in files.items():
        data = (ROOT / ".dist" / filename).read_bytes()
        if hashlib.sha256(data).hexdigest() != pinned[name]:
            raise ValueError(f"Unexpected SHA-256 for {filename}")
        originals[name] = data

    cpu_arch = defaultdict(set)
    cpu_fields = defaultdict(set)
    graphics = set()
    missing_specs = {kind: identities[kind].keys() - specs[kind].keys() - reference[kind].keys()
                     for kind in ("cpu", "gpu")}
    missing_arch = {k for k, part in specs["cpu"].items()
                    if k not in reference["cpu"] and not part.get("architecture")}
    customer_rows = []
    tech_gpu, video_gpu = defaultdict(set), defaultdict(set)
    with ZipFile(io.BytesIO(originals["techapi"])) as source:
        for name in source.namelist():
            if not re.search(r"/data/(cpu|gpu)/(intel|amd|nvidia)/20\d\d/consumer/[^/]+\.json$", name):
                continue
            row = json.loads(source.read(name))
            if not row.get("verified") or not row.get("release_date") or int(row["release_date"][:4]) < 2006:
                continue
            kind = "cpu" if "/cpu/" in name else "gpu"
            key = importer.canonical(row["name"], row["manufacturer"], kind)[0]
            if kind == "cpu" and key in identities[kind] and importer.source_urls(row):
                cpu_arch[key].add(row.get("architecture") or "(empty)")
                cpu_fields[key].update(k for k in ("base_clock_ghz", "boost_clock_ghz", "cores", "threads") if row.get(k))
                if row.get("integrated_graphics"):
                    graphics.add(key)
                if key == CPU:
                    customer_rows.append({k: row.get(k) for k in ("architecture", "integrated_graphics")})
            elif kind == "gpu" and key in missing_specs["gpu"]:
                signals = tech_gpu[key]
                for field in ("architecture", "base_clock_mhz", "boost_clock_mhz", "memory_bandwidth_gbps", "memory_gb"):
                    if not row.get(field):
                        signals.add("missingOrZero_" + field)
                if not (row.get("stream_processors") or row.get("cuda_cores")):
                    signals.add("missingOrZeroLanes")
                if not re.fullmatch(r"GDDR[34567]X?|DDR[2345]|HBM[23]E?", row.get("memory_type") or "", re.I):
                    signals.add("memoryTypeOutsideAllowlist")

    for row in json.loads(originals["video"])["data"]:
        if row["segment"] != "consumer" or not row.get("release_date") or int(row["release_date"][:4]) < 2006:
            continue
        key = importer.canonical(row["name"], row["brand"], "gpu")[0]
        if key in missing_specs["gpu"]:
            signals = video_gpu[key]
            if "shared" in (row.get("memory_type") or "").lower():
                signals.add("explicitSharedMemory")
            if re.search(r"(?:mobile|laptop|\d[ms]\b)", row["name"], re.I):
                signals.add("mobilePattern")
            for field in ("architecture", "memory_type", "base_clock_mhz", "shading_units", "memory_bandwidth_gbps"):
                if not row.get(field):
                    signals.add("missingOrZero_" + field)

    labels = Counter(" | ".join(sorted(cpu_arch.get(k, {"(no join)"}))) for k in missing_arch)
    cpu_no_link = {k for k in graphics if not identities["cpu"][k].get("integratedGpu")}
    gpu_no_join = missing_specs["gpu"] - tech_gpu.keys() - video_gpu.keys()
    cpu_no_spec_joined = missing_specs["cpu"] & cpu_arch.keys()
    no_model = (specs["cpu"].keys() - reference["cpu"].keys()) & cpu_arch.keys()
    clocks = {}
    for field, upstream in (("baseMHz", "base_clock_ghz"), ("maxMHz", "boost_clock_ghz")):
        missing = {k for k in no_model if not specs["cpu"][k].get(field)}
        clocks[field] = {"missingAmongJoined": len(missing),
                         "alsoAbsentOrZeroInAllJoinedRows": sum(upstream not in cpu_fields[k] for k in missing)}

    def summarize(rows):
        return {"joinedIds": len(rows), "signals": Counter(s for signals in rows.values() for s in signals),
                "noneOfTheseSignals": sum(not signals for signals in rows.values())}

    return {
        "schema": "G0-ingestion-v1",
        "scope": "Pinned consumer records since 2006, verified for TechAPI with allowlisted CPU URLs. "
                 "Canonical joins to identity IDs. Signals overlap across sources, fields and variants. "
                 "Nonempty graphics text does not prove a supported iGPU. No mapping or new estimate inferred.",
        "provenance": identities["provenance"], "verifiedSha256": pinned,
        "cpu": {
            "techApiJoinedIds": len(cpu_arch), "withGraphicsText": len(graphics),
            "withGraphicsTextButNoIdentityLink": len(cpu_no_link),
            "withoutReferenceOrSupplement": len(missing_specs["cpu"]),
            "ofWhichTechApiJoined": len(cpu_no_spec_joined),
            "joinedWithoutCores": sum("cores" not in cpu_fields[k] for k in cpu_no_spec_joined),
            "joinedWithoutThreads": sum("threads" not in cpu_fields[k] for k in cpu_no_spec_joined),
            "unmodelledSupplementsJoined": len(no_model),
            "unmodelledClockGaps": clocks,
            "unclassifiedWithoutReference": len(missing_arch),
            "rawArchitectureSetsAtLeastTenIds": {k: n for k, n in labels.items() if n >= 10},
            "otherArchitectureSetsIds": sum(n for n in labels.values() if n < 10),
        },
        "gpu": {
            "withoutReferenceOrSupplement": len(missing_specs["gpu"]),
            "techApi": summarize(tech_gpu), "videoCardReview": summarize(video_gpu),
            "videoExplicitShared": sum("explicitSharedMemory" in signals for signals in video_gpu.values()),
            "both": len(tech_gpu.keys() & video_gpu.keys()), "neither": len(gpu_no_join),
        },
        "customer": {"cpu": CPU, "techApi": customer_rows, "gpu": GPU, "gpuNeitherSpecSource": GPU in gpu_no_join},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Compare with the frozen evidence")
    mode.add_argument("--write", action="store_true", help="Create or replace evidence")
    parser.add_argument("--raw", action="store_true", help="Run the separate local source audit instead")
    args = parser.parse_args()
    inputs = [json.loads((ROOT / path).read_bytes()) for path in FILES]
    result = (raw if args.raw else portable)(*inputs)
    target = ROOT / "docs/reliability/evidence" / ("hardware-ingestion.json" if args.raw else "hardware.json")
    content = json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n"
    if not args.write and not args.check:
        print(content, end="")
        return
    if args.write:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8", newline="\n")
    elif target.read_text(encoding="utf-8") != content:
        raise SystemExit(f"Results differ from {target.name}")
    print(f"{target.name} {'written' if args.write else 'verified'}")


if __name__ == "__main__":
    main()
