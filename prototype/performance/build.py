"""Precompute the local, attribution-preserving hardware reference. No network access."""

import argparse
import hashlib
import json
import math
import re
from pathlib import Path
from statistics import median

if not __package__:  # Also support python prototype/performance/build.py
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from prototype.performance.admission import apply_hosts, cpu_method, dedicated_family
from prototype.performance.architectures import gpu_family

DIRECTORY = Path(__file__).resolve().parent
WIKI = "https://en.wikipedia.org/w/index.php?oldid="
CC = "https://creativecommons.org/licenses/by-sa/4.0/"
REVISIONS = {
    "intel": 1388046550, "intelmobile": 1383586344, "fx": 1376351020,
    "ryzen": 1388877718, "intelgpu": 1388047898, "amd": 1390148462,
    "nvidia": 1389131939, "amdlist": 1389060469, "amdigpu": 1389060469,
    "phenom": 1354503671, "athlon": 1346877393, "cpu-architecture": 1370163773,
}
SPEC_POLICY = "https://www.spec.org/products/fairuse/spec_cpu/#retired-spec-cpu-2006-benchmark"
CPU_ARCHITECTURES = {
    # x86 front-end decode width baseline, with multiple cores per module
    # for the AMD module designs. These are structural proxies for IPC.
    "core2": (4, 1), "nehalem": (4, 1), "sandy": (4, 1), "ivy": (4, 1),
    "haswell": (4, 1), "broadwell": (4, 1), "skylake": (4, 1),
    "willow": (4, 1), "golden-cove": (6, 1), "k10": (3, 1), "bulldozer": (4, 2),
    "piledriver": (4, 2), "steamroller": (4, 1), "zen": (4, 1),
    "zen+": (4, 1), "zen2": (4, 1), "zen3": (4, 1), "zen3+": (4, 1), "zen4": (4, 1),
}
RELATED_ARCHITECTURES = {"broadwell": "haswell", "willow": "skylake", "golden-cove": "skylake",
                         "bulldozer": "piledriver", "zen+": "zen", "zen2": "zen",
                         "zen3": "zen2", "zen3+": "zen3", "zen4": "zen3"}
GPU_FAMILIES = {
    "gtx 1060": ["gtx 1060 3gb", "gtx 1060 6gb"],
    "gtx 1050": ["gtx 1050 2gb", "gtx 1050 3gb"],
    "gt 1030": ["gt 1030 gddr5", "gt 1030 ddr4"],
    "radeon hd 2600": ["radeon hd 2600 pro", "radeon hd 2600 xt"],
}
PAIRED_HOSTS = [
    ("hd graphics 4000", "i5-3317u", 350, 1050, [1333, 1600], [17, 17], "ark:65707"),
    ("uhd graphics 620", "i5-8250u", 300, 1100, [1866, 2400], [10, 25], "ark:124967"),
    ("iris xe 96 eu", "i7-1165g7", 300, 1300, [3200, 4267], [12, 28], "ark:208921"),
    ("iris xe 80 eu", "i5-1135g7", 300, 1300, [3200, 4267], [12, 28], "ark:208658"),
    ("iris xe 80 eu", "i5-1240p", None, 1300, [3200, 5200], [20, 64], "ark:132221"),
    ("radeon vega 8", "ryzen 7 5800h", None, 2000, [3200, 3200], [35, 54], "amd:7-5800h"),
]
MOBILE = re.compile(r"\d(?:u|p|h|hs|hx|qm|m|g[147])$")
HYBRID_PERFORMANCE_CORES = {"i5-1235u": 2, "i7-1255u": 2, "i5-1240p": 4, "i5-1250p": 4,
                            "i7-1260p": 4, "i7-1270p": 4, "i7-1280p": 6}


def rows(filename):
    for line in (DIRECTORY / filename).read_text().splitlines():
        if line and not line.startswith("#"):
            yield line.split("|")


def source(key):
    manufacturers = {
        "intel-i3-380m": "https://cdrdv2-public.intel.com/600249/core-mobile-spec-update.pdf#page=22",
        "amd-rx5700": "https://www.amd.com/en/support/downloads/drivers.html/graphics/radeon-rx/radeon-rx-5000-series/amd-radeon-rx-5700.html",
        "nvidia-1070ti": "https://www.nvidia.com/content/nvidiaGDC/zz/en_ZZ/geforce/products/10series/geforce-gtx-1070-ti.html",
    }
    if key in manufacturers:
        return manufacturers[key]
    if key == "intel-hybrid":
        return "https://download.intel.com/newsroom/2022/ces2022/12th-gen-intel-mobile-product-brief.pdf#page=8"
    if key == "golden-cove":
        return "https://cdrdv2-public.intel.com/814198/248966-Optimization-Reference-Manual-V1-049.pdf#page=62"
    if key.startswith("ark:"):
        return f"https://www.intel.com/content/www/us/en/products/sku/{key[4:]}/specifications.html"
    if key.startswith("amd:"):
        part = f"amd-ryzen-{key[4:]}"
        return ("https://www.amd.com/en/support/downloads/drivers.html/processors/"
                f"ryzen/ryzen-5000-series/{part}.html")
    return WIKI + str(REVISIONS[key])


def cpu_id(model):
    if re.match(r"i[3579]-", model):
        return f"intel core {model}"
    if model.startswith(("core ", "pentium", "celeron")):
        return f"intel {model}"
    return f"amd {model}"


def gpu_id(model):
    if model.startswith("radeon"):
        return f"amd {model}"
    if model.startswith(("hd graphics", "uhd", "iris", "arc")):
        return f"intel {model}"
    return f"nvidia {model}"


def span(raw):
    values = [float(value) for value in raw.split(":")]
    return [min(values), max(values)]


def rounded(value):
    return round(value, 6)


def work_clock(base, boost, mobile, multi):
    # One active core has more package headroom than a full-core run.
    low = base if multi else max(base, boost * (0.65 if mobile else 0.85))
    return [low / 1000, boost / 1000]


def gpu_resources(lanes, tmu, rop, clock, memory, separate=None, shared=False):
    # Compare single-issue vector capability. Some GPUs (e.g., RDNA3) can
    # issue an additional eligible instruction. That ideal case is not assumed.
    # Shared clocks are scenario inputs, not frequency measurements.
    low, boost = clock
    core = [max(low or 0, boost * 0.55), boost] if shared else clock
    # Some old pre-Fermi NVIDIA parts use one vector MAD per lane per shader clock.
    shader = separate or core
    result = {"compute": [rounded(f * lanes * 2 / 1000) for f in shader]}
    if tmu:
        result["texture"] = [rounded(f * tmu / 1000) for f in core]
    if rop:
        result["pixel"] = [rounded(f * rop / 1000) for f in core]
    result["bandwidth"] = [rounded(memory[0] * 8 * 0.5 / 1000),
                           rounded(memory[1] * 8 * 2 / 1000)] if shared else memory
    return result


def build():
    parts = {}
    calibration = {}
    anchors = {}
    supplemental = json.loads((DIRECTORY / "specifications.json").read_text(encoding="utf-8"))
    for name, raw_score, sponsor, result, split in rows("cpu-anchors.tsv"):
        score = float(raw_score)
        anchor = {"value": score, "metric": "SPECint_rate_base2006", "retired": True,
                  "sponsor": sponsor, "publication_date_from_id":
                  re.search(r"cpu2006-(\d{8})-", result)[1], "url": result,
                  "split": split, "status": "measured", "terms": SPEC_POLICY}
        anchors[cpu_id(name)] = anchor

    for name, arch, raw_cores, raw_threads, raw_base, raw_boost, origin in rows("cpu.tsv"):
        model = cpu_id(name)
        if model in parts:
            raise ValueError(f"Duplicate CPU identity: {model}")
        cores, threads, base, boost = map(int, [raw_cores, raw_threads, raw_base, raw_boost])
        width, shared = CPU_ARCHITECTURES[arch]
        anchor = anchors.get(model)
        parts[model] = {"architecture": arch, "cores": cores, "threads": threads, "baseMHz": base,
                        "maxMHz": boost, "mobile": bool(MOBILE.search(name)),
                        "status": "manufacturer_or_reference_specification",
                        "sources": [source(origin), source(arch if arch == "golden-cove" else "cpu-architecture")]}
        if name in HYBRID_PERFORMANCE_CORES:
            parts[model]["performanceCores"] = HYBRID_PERFORMANCE_CORES[name]
        if anchor and anchor["split"] == "train":
            capacity = cores * width / shared
            clock = math.sqrt(base * boost) / 1000
            calibration.setdefault(arch, []).append((model, anchor["value"] / (capacity * clock)))
    for model, part in supplemental["cpu"].items():
        if model not in parts and part.get("evidenceOnly"):
            admission = cpu_method(model, part)
            if admission:
                arch, method = admission
                parts[model] = {**{k: v for k, v in part.items() if k not in {"evidenceOnly", "supersededTechAPI"}},
                                "architecture": arch, "sourceAdmission": method,
                                "sourceFamily": part["architecture"], "status": "manufacturer_or_reference_specification"}
            continue
        if (model not in parts and not part.get("evidenceOnly") and part.get("architecture") in CPU_ARCHITECTURES
                and all(part.get(k) for k in ("baseMHz", "maxMHz", "cores", "threads"))):
            parts[model] = {**part, "status": "manufacturer_or_reference_specification"}
    # Reuse relative per-cycle rate information, never combine SPEC scores
    # with another workload. Extrapolation uncertainty comes from the complete
    # spread of trained architecture medians. A one-SKU group uses pooled spread.
    architecture_medians = {arch: median(score for _, score in samples)
                            for arch, samples in calibration.items()}
    norm = median(architecture_medians.values())
    pooled = [min(architecture_medians.values()) / norm, max(architecture_medians.values()) / norm]
    # Per-core transfer baseline over the existing training families only.
    # Decode width is unknown for the new families. Do not assign them one.
    core_rates = [rate / norm * CPU_ARCHITECTURES[arch][0] / CPU_ARCHITECTURES[arch][1]
                  for arch, rate in architecture_medians.items()]
    for model, part in parts.items():
        arch = part["architecture"]
        cores, threads = part["cores"], part["threads"]
        base = part["baseMHz"]
        boost = base if part.get("boostStatus") == "inapplicable" else part["maxMHz"]
        transfer = part.get("sourceAdmission") == "pooled_per_core"
        width, shared = (median(core_rates), 1) if transfer else CPU_ARCHITECTURES[arch]
        parent = RELATED_ARCHITECTURES.get(arch)
        samples = calibration.get(arch, [])
        borrowed = not samples and bool(calibration.get(parent))
        if borrowed:
            samples = calibration[parent]
        relative = [s / norm for _, s in samples]
        per_cycle = median(relative) if relative else 1
        spread = ([min(relative), max(relative)] if len(relative) >= 2 and not borrowed else pooled)
        spread = [min(spread[0], per_cycle), max(spread[1], per_cycle)]
        if transfer:
            spread = [min(core_rates) / width, max(core_rates) / width]
        # Retain only half of the measured per-cycle adjustment on the log
        # scale for ST. Multicopy scores include non-IPC system effects.
        single_scale = math.sqrt(per_cycle)
        st = work_clock(base, boost, part["mobile"], False)
        mt = work_clock(base, boost, part["mobile"], True)
        performance_cores = part.get("performanceCores") or cores
        # Hybrid throughput uses only P-cores in the lower scenario. The
        # upper bound uses the scheduler having access to all hardware threads.
        def axis(values, capacity, scale, bounds, max_capacity):
            return {"range": [rounded(values[0] * capacity * bounds[0]),
                               rounded(values[1] * max_capacity * bounds[1])],
                    "point": rounded(math.sqrt(values[0] * values[1]) * capacity * scale)}
        part["derived"] = {
            "singleThread": axis(st, width, single_scale, list(map(math.sqrt, spread)), width),
            "multiThread": axis(mt, performance_cores * width / shared, per_cycle, spread, threads * width / shared),
            "architectureAnchors": [m for m, _ in samples],
            **({"pooledPerCoreRate": rounded(width)} if transfer else
               {"frontendWidth": width, "coresPerSharedFrontend": shared}),
            "relativeRatePerCycle": rounded(per_cycle),
            "relatedArchitecture": parent,
            "status": "experimental_derived" if samples and not borrowed else "experimental_extrapolated",
        }
        part["measured"] = {"integerThroughput": anchors[model]} if model in anchors else {}
        part["missing"] = ["measuredSingleThread", "measuredGaming", "systemSustainedClocks"]
        if model not in anchors:
            part["missing"].append("measuredIntegerThroughput")
    gpus = {}
    for name, arch, lanes, tmu, rop, raw_clock, raw_mem, raw_shader, raw_power, feature, origin in rows("gpu.tsv"):
        lanes, tmu, rop = int(lanes), int(tmu or 0), int(rop or 0)
        clock = [None, float(raw_clock[1:])] if raw_clock.startswith(":") else span(raw_clock)
        memory = span(raw_mem)
        shader = span(raw_shader) if raw_shader else None
        shared = origin in {"intelgpu", "amdigpu"} and not name.startswith("arc")
        model = gpu_id(name)
        variant = {
            "architecture": arch, "lanes": lanes, "textureUnits": tmu or None, "pixelUnits": rop or None,
            "clockMHz": clock, "shaderMHz": shader, "powerWatts": span(raw_power),
            "memory": "shared" if shared else "dedicated",
            "memoryMTps" if shared else "memoryGBps": memory,
            "featureLevel": feature, "sources": [source(origin)],
            "derived": gpu_resources(lanes, tmu, rop, clock, memory, shader, shared),
        }
        gpus.setdefault(model, {"status": "experimental_derived", "measured": {},
                                 "missing": ["measuredGaming", "systemSustainedClocks"], "variants": []})
        gpus[model]["variants"].append(variant)
    # Reuse the feature-level floor from the sourced architecture tables.
    feature_floors = {}
    for gpu in gpus.values():
        for variant in gpu["variants"]:
            arch = variant["architecture"]
            feature_floors[arch] = min(feature_floors.get(arch, variant["featureLevel"]), variant["featureLevel"])
    feature_floors.update({"maxwell": "11_0", "ada": "12_0", "blackwell": "12_0", "rdna4": "12_0"})
    for model, options in supplemental["gpu"].items():
        # Existing board capacities also apply to manually sourced GPU rows,
        # independently of architecture model admission. Partial records and
        # CPU-specific shared memory must never contribute a VRAM floor.
        admission = dedicated_family(model, options) if model not in gpus else None
        options = [part for part in options if "clockMHz" in part]
        if not options:
            continue
        if model in gpus:
            capacities = [part["vramMiB"] for part in options if part.get("vramMiB")]
            if len(capacities) == len(options):
                for variant in gpus[model]["variants"]:
                    variant["vramMiB"] = min(capacities)
                    suffix_capacities = [entry["vramMiB"]
                        for identifier, entries in supplemental["gpu"].items()
                        if re.fullmatch(re.escape(model) + r" \d+gb", identifier)
                        for entry in entries if entry.get("vramMiB") and "clockMHz" in entry]
                    variant["vramMiBIsFloor"] = any(value != min(capacities) for value in suffix_capacities)
            continue
        variants = []
        for part in options:
            if part.get("evidenceOnly") and not admission:
                continue
            architecture = admission or gpu_family(part["architecture"])
            part = {k: v for k, v in part.items() if k not in {"reportedArchitecture", "boostStatus", "evidenceOnly"}}
            if admission:
                part["sourceAdmission"] = "dedicated_resources"
                # An unspecified board does not prove a particular VRAM size.
                if not model.endswith(f' {part["vramMiB"] // 1024}gb'):
                    part.pop("vramMiB")
            if architecture is None:
                continue
            shared = part["memory"] == "shared"
            bandwidth = part["memoryMTps" if shared else "memoryGBps"]
            variants.append({**part, "architecture": architecture, "featureLevel": feature_floors.get(architecture),
                             "featureLevelIsFloor": True,
                             "derived": gpu_resources(part["lanes"], None, None, part["clockMHz"], bandwidth,
                                                      shared=shared)})
        if variants:
            gpus[model] = {"status": "experimental_derived", "measured": {},
                           "missing": ["measuredGaming", "systemSustainedClocks"], "variants": variants}
    for name, alternatives in GPU_FAMILIES.items():
        gpus[gpu_id(name)] = {"status": "experimental_derived", "variantsOf": list(map(gpu_id, alternatives)),
                             "measured": {}, "missing": ["exactRetailVariant", "measuredGaming", "systemSustainedClocks"]}
    for name, cpu, clock_base, clock_boost, memory, power, origin in PAIRED_HOSTS:
        part = gpus[gpu_id(name)]
        variant = part["variants"][0]
        part.setdefault("hosts", {})[cpu_id(cpu)] = {
            **variant, "clockMHz": [clock_base, clock_boost], "memoryMTps": memory, "powerWatts": power,
            "sources": [source(origin), *variant["sources"]],
            "derived": gpu_resources(variant["lanes"], variant["textureUnits"],
                                     variant["pixelUnits"], [clock_base, clock_boost], memory, shared=True),
        }
    apply_hosts(gpus, supplemental, gpu_resources)
    return {
        "version": "lowspec-hardware-1.3.0", "licensing": {
            "specificationTableAdaptations": {"license": CC, "modified": True,
                                                "sources": {key: source(key) for key in REVISIONS}},
            "supplementalSpecifications": supplemental["provenance"],
            "cpuMeasurements": {"terms": SPEC_POLICY, "retired": True,
                                "notice": "SPEC and SPECint are trademarks of the Standard Performance Evaluation Corporation."},
        },
        "inputSHA256": {name: hashlib.sha256((DIRECTORY / name).read_bytes().replace(b"\r\n", b"\n")).hexdigest()
                        for name in ("cpu.tsv", "gpu.tsv", "cpu-anchors.tsv", "specifications.json")},
        "cpu": parts, "gpu": gpus,
        "multithreadCalibration": {"normalizer": rounded(norm), "architectureSpread": list(map(rounded, pooled)),
                                   "counts": {key: len(values) for key, values in calibration.items()}},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output = DIRECTORY / "reference.v1.json"
    content = json.dumps(build(), sort_keys=True, separators=(",", ":")) + "\n"
    if args.check:
        if output.read_text() != content:
            parser.exit(1, "Hardware reference is stale. Run python prototype/performance/build.py.\n")
    else:
        output.write_text(content, newline="\n")


if __name__ == "__main__":
    main()
