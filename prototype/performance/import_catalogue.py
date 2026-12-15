"""Select consumer identities and specification fields from pinned, licensed inputs."""

import argparse
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlparse
from zipfile import ZipFile

from steam_pipeline.normalize import model
from .recovery import INTEL_SHA, architecture_fields, exact_adapter, partial_gpu, recover_cpu


ROOT = Path(__file__).resolve().parents[2]
TECH = "https://github.com/GetTechAPI/TechAPI/tree/cbaa97f431417e44a9146547d8689aad1ab52455/data"
VIDEO = "https://videocard.review/data"
BOTTLENECK = "https://calculatebottleneck.com/dataset"
VALVE = "https://www.steamdeck.com/en/tech"
AMD_Z = "https://www.amd.com/en/products/processors/handhelds/ryzen-z-series.html"
PINS = {
    "bottleneck": "066ba89539d28b85704a063ff65314e95a3c2adb1994d72267d8d728b24fc3a2",
    "techapi": "50197080db06df59448781d8b8f77463e0a288158183fe8b39b1f7f1b64c333b",
    "video": "a98c2d1d9bfdac66c8d04f924bd9b076dee2a006ed79408594c21d59a9640d56",
}
# Existing comparison proxies. Source families are normalised separately.
ARCH = {
    "conroe": "core2", "merom": "core2", "penryn": "core2", "wolfdale": "core2", "yorkfield": "core2",
    "nehalem": "nehalem", "westmere": "nehalem", "sandy bridge": "sandy", "ivy bridge": "ivy",
    "haswell": "haswell", "broadwell": "broadwell", "skylake": "skylake", "kaby lake": "skylake",
    "coffee lake": "skylake", "whiskey lake": "skylake", "comet lake": "skylake", "rocket lake": "willow",
    "k10": "k10", "bulldozer": "bulldozer", "piledriver": "piledriver", "steamroller": "steamroller",
    "zen": "zen", "zen+": "zen+", "zen 2": "zen2", "zen 3": "zen3", "zen 3+": "zen3+", "zen 4": "zen4",
    "core 2": "core2", "coffee lake refresh": "skylake",
    "alder lake": "golden-cove", "raptor lake": "golden-cove", "raptor lake refresh": "golden-cove",
}

def intel_core_architecture(model):
    """Resolve the established Core generation naming convention only."""
    match = re.fullmatch(r"intel core i[3579]-(\d{3,5})([a-z]*\d*)", model)
    if not match:
        return None
    sku, suffix = match.groups()
    if len(sku) == 3:
        return "nehalem"
    generation = int(sku[:2] if len(sku) == 5 else sku[0])
    if suffix.startswith("g") and sku.startswith(("10", "11")):
        return "willow"
    return {2: "sandy", 3: "ivy", 4: "haswell", 5: "broadwell", 6: "skylake",
            7: "skylake", 8: "skylake", 9: "skylake", 10: "skylake", 11: "willow",
            12: "golden-cove", 13: "golden-cove", 14: "golden-cove"}.get(generation)


def canonical(name, brand, kind):
    name = re.sub(r"[®™]", "", name)
    qualifier = re.search(r"\s*\(([^)]*)\)\s*$", name)
    if qualifier:
        suffix = qualifier[1]
        relevant = kind == "gpu" and re.fullmatch(r"mobile|laptop(?: gpu)?|\d+\s*gb|gddr[34567]|ddr[2345]", suffix, re.I)
        name = name[:qualifier.start()] + (" " + suffix if relevant else "")
    name = re.sub(r"\b(?:CPU|Processor)\b", "", name, flags=re.I) if kind == "cpu" else name
    name = re.sub(r"\s+", " ", name).strip()
    if kind == "gpu":
        name = re.sub(r"(\d)\s+GB\b", r"\1GB", name, flags=re.I)
        # Integrated product names and M/MX/S SKUs already identify the chip.
        if brand == "intel" and re.search(r"\b(?:uhd|hd|iris)\b", name, re.I):
            name = re.sub(r"\s+(?:Mobile|Laptop(?: GPU)?)$", "", name, flags=re.I)
        if brand == "amd" and re.search(r"\b(?:vega (?:[3-9]|10|11)|radeon [67-8]\d[0-9]m)\b", name, re.I):
            name = re.sub(r"\s+(?:Mobile|Laptop(?: GPU)?)$", "", name, flags=re.I)
        name = re.sub(r"((?:\d[mMsS]|MX\d+)(?: XT)?)\s+(?:Mobile|Laptop(?: GPU)?)$", r"\1", name, flags=re.I)
        name = re.sub(r"\s+(?:Mobile|Laptop(?: GPU)?)$", " Laptop GPU", name, flags=re.I)
    if not re.match(rf"^{brand}\b", name, re.I):
        name = f"{brand.upper() if brand != 'intel' else 'Intel'} {name}"
    name = re.sub(r"^NVIDIA NVIDIA ", "NVIDIA ", name, flags=re.I)
    return model(name, kind) or name.casefold(), name


def source_urls(row):
    return [url for url in row.get("source_urls", []) if urlparse(url).hostname in {
        "www.amd.com", "amd.com", "www.intel.com", "ark.intel.com", "intel.com", "en.wikipedia.org",
    }]


def add_identity(devices, kind, brand, name, source, year=0):
    key, label = canonical(name, brand, kind)
    if key not in devices[kind]:
        devices[kind][key] = {"label": label, "source": source, "year": year}
    part = devices[kind][key]
    for alias in {label, name.strip()} - {part["label"]}:
        if alias not in part.get("aliases", []):
            part.setdefault("aliases", []).append(alias)
    return key


def import_cpu(devices, specs, archive):
    def priority(record):
        # Retain the reviewed complete row over a more verbose partial variant.
        return (not record.get("evidenceOnly"), len(record))

    adapters = {}
    slugs = {}
    with ZipFile(archive) as source:
        for name in sorted(source.namelist()):
            if not re.search(r"/data/cpu/(intel|amd)/20\d\d/consumer/[^/]+\.json$", name):
                continue
            row = json.loads(source.read(name))
            brand, label = row["manufacturer"], row["name"]
            year = int(row["release_date"][:4])
            urls = source_urls(row)
            if year < 2006 or not row.get("verified") or not urls or not re.search(
                r"\b(?:core|pentium|celeron|processor n\d+|atom|athlon|ryzen|phenom)\b|\b(?:fx|[ae]\d{1,2})[- ]\d+", label, re.I
            ) or re.search(r"\b(?:engineering sample|prototype|es sample)\b", label, re.I):
                continue
            key = add_identity(devices, "cpu", brand, label, "techapi", year)
            slugs.setdefault(key, []).append(row["slug"])
            graphics = row.get("integrated_graphics") or ""
            if graphics or row.get("memory_support"):
                specs["platforms"].setdefault(key, []).append({
                    "sourceId": row["slug"], "graphics": graphics or None,
                    "memorySupport": row.get("memory_support"),
                })
            if adapter := exact_adapter(graphics):
                adapters.setdefault(key, set()).add(adapter)
            if re.search(r"\b(?:vega [3-9]|vega 1[01]|\d{3,4}[mv]|(?:uhd|hd|iris) (?:graphics )?\d{3,4})\b", graphics, re.I):
                graphics = re.sub(r"Radeon RX Vega ", "Radeon Vega ", graphics, flags=re.I)
                adapter = canonical(graphics, brand, "gpu")[0]
                adapters.setdefault(key, set()).add(adapter)
            base, boost, cores, threads = (row.get(k) for k in ("base_clock_ghz", "boost_clock_ghz", "cores", "threads"))
            complete = bool(cores and threads and 1 <= cores <= threads <= 192)
            arch_text = (row.get("architecture") or "").casefold()
            arch = ARCH.get(arch_text)
            if arch is None:
                arch = next((ARCH[value] for value in sorted(ARCH, key=len, reverse=True)
                             if arch_text.startswith(value + " (") or f"({value})" in arch_text), None)
            inferred = arch is None
            if arch is None:
                arch = intel_core_architecture(key)
            if arch == "golden-cove" and row.get("p_cores") is None:
                arch = None
            part = {"sources": urls[:3], "mobile": row["segment"] == "laptop"}
            if complete:
                part.update(cores=cores, threads=threads)
            performance_cores = row.get("p_cores")
            if complete and performance_cores and 0 < performance_cores <= cores:
                part["performanceCores"] = performance_cores
            if base and 0.2 <= base <= 7:
                part["baseMHz"] = round(base * 1000)
            if boost and (base or 0) <= boost <= 7:
                part["maxMHz"] = round(boost * 1000)
            if complete and not boost and base and arch in {"core2", "k10"} and key.startswith(("intel core 2 ", "amd athlon ")):
                part["maxMHz"] = part.get("baseMHz")
            if arch and complete:
                part["architecture"] = arch
                if inferred:
                    part["architectureBasis"] = "Intel Core generation specification proxy"
            if not (complete and arch and part.get("baseMHz") and part.get("maxMHz")):
                part = recover_cpu(key, row, part)
                if not part:
                    specs["unusable"]["cpu"][key] = row["slug"]
                    continue
                part["sourceId"] = row["slug"]
            prior = specs["cpu"].get(key)
            if not prior or priority(part) > priority(prior):
                specs["cpu"][key] = part
    specs["cpuVariantIds"] = {k: v for k, v in slugs.items() if len(v) > 1}
    return adapters


def import_gpus(devices, specs, reference_path, video_path, candidates):
    reference = json.loads(reference_path.read_text(encoding="utf-8"))
    if "CC BY 4.0" not in reference["metadata"]["license"]:
        raise ValueError("The CalculateBottleneck data license changed")
    for row in reference["data"]["cpus"]:
        if row["brand"] not in {"Intel", "AMD"} or row["release_year"] < 2006:
            continue
        add_identity(devices, "cpu", row["brand"].lower(), row["name"], "calculatebottleneck", row["release_year"])
    for row in reference["data"]["gpus"]:
        if row["release_year"] < 2006:
            continue
        add_identity(devices, "gpu", row["brand"].lower(), row["name"], "calculatebottleneck", row["release_year"])
    video = json.loads(video_path.read_text(encoding="utf-8"))
    if video["license"] != "CC BY-SA 4.0":
        raise ValueError("The Video Card Review data license changed")
    for row in video["data"]:
        label, brand = row["name"], row["brand"]
        release = row.get("release_date")
        if row["segment"] != "consumer" or not release or int(release[:4]) < 2006:
            continue
        key = add_identity(devices, "gpu", brand, label, "video-card-review", int(release[:4]))
        if partial := partial_gpu(row, VIDEO, tech=False):
            candidates.setdefault(key, []).append(partial)
        else:
            specs["unusable"]["gpu"].setdefault(key, []).append(["video", row["slug"]])
        memory, architecture = row.get("memory_type"), row.get("architecture")
        if not architecture or not memory or "shared" in memory.lower():
            continue
        base, boost, lanes, bus = (row.get(k) for k in (
            "base_clock_mhz", "boost_clock_mhz", "shading_units", "memory_bandwidth_gbps",
        ))
        if not (base and 100 <= base <= 4000 and (boost is None or base <= boost <= 4000)
                and lanes and 1 <= lanes <= 30000 and bus and 1 <= bus <= 4000):
            continue
        if re.search(r"(?:mobile|laptop|\d[ms]\b)", label, re.I):
            # Mobile board power varies by OEM. The source lacks guaranteed sustained ranges.
            continue
        spec = {**architecture_fields(architecture.casefold()), "lanes": lanes, "clockMHz": [base, boost or base],
                "memory": "dedicated", "memoryGBps": [bus, bus], "sources": [VIDEO]}
        if boost is None:
            spec["boostStatus"] = "unknown"
        memory_gb = row.get("memory_size_gb")
        if isinstance(memory_gb, (int, float)) and memory_gb >= 1 and memory_gb * 1024 == int(memory_gb * 1024):
            spec["vramMiB"] = int(memory_gb * 1024)
        if spec not in specs["gpu"].setdefault(key, []):
            specs["gpu"][key].append(spec)

def import_tech_gpus(devices, specs, archive, candidates):
    with ZipFile(archive) as source:
        for name in sorted(source.namelist()):
            if not re.search(r"/data/gpu/(intel|amd|nvidia)/20\d\d/consumer/[^/]+\.json$", name):
                continue
            row = json.loads(source.read(name))
            if not row.get("verified") or not row.get("release_date") or int(row["release_date"][:4]) < 2006:
                continue
            key = add_identity(devices, "gpu", row["manufacturer"], row["name"], "techapi", int(row["release_date"][:4]))
            if key in specs["gpu"]:
                continue
            if partial := partial_gpu(row, TECH, tech=True):
                candidates.setdefault(key, []).append(partial)
            else:
                specs["unusable"]["gpu"].setdefault(key, []).append(["techapi", row["slug"]])
            architecture = row.get("architecture")
            lanes = row.get("stream_processors") or row.get("cuda_cores")
            base, boost, bandwidth, capacity = (row.get(field) for field in (
                "base_clock_mhz", "boost_clock_mhz", "memory_bandwidth_gbps", "memory_gb"))
            if not (architecture and lanes and base and boost and bandwidth and capacity and
                    1 <= lanes <= 30000 and 100 <= base <= boost <= 4000 and
                    1 <= bandwidth <= 4000 and 0 < capacity <= 64):
                continue
            if not re.fullmatch(r"GDDR[34567]X?|DDR[2345]|HBM[23]E?", row.get("memory_type") or "", re.I):
                continue
            mobile = bool(re.search(r"mobile|laptop|\d[mMsS]\b", row["name"], re.I))
            lower = min(base, boost * .55) if mobile else base
            part = {**architecture_fields(architecture.casefold()), "lanes": lanes,
                    "clockMHz": [lower, boost], "advertisedClockMHz": [base, boost],
                    "memory": "dedicated", "memoryGBps": [bandwidth, bandwidth],
                    "vramMiB": round(capacity * 1024), "sources": [TECH], "mobile": mobile}
            if mobile:
                part["powerScenario"] = "Unknown notebook power limit; widened lower clock scenario"
            specs["gpu"][key] = [part]


def add_handheld(devices, specs):
    for code, variant, year, memory in [("0405", "LCD", 2022, 5500), ("0932", "OLED", 2023, 6400)]:
        cpu = "amd custom apu " + code
        gpu = "amd custom gpu " + code
        devices["cpu"][cpu] = {"label": f"Steam Deck {variant} CPU", "source": "valve", "year": year,
                               "aliases": [f"AMD Custom APU {code}"], "integratedGpu": gpu}
        devices["gpu"][gpu] = {"label": f"Steam Deck {variant} Graphics", "source": "valve", "year": year,
                               "aliases": [f"AMD Custom GPU {code}"]}
        specs["cpu"][cpu] = {"architecture": "zen2", "mobile": True, "cores": 4, "threads": 8,
                             "baseMHz": 2400, "maxMHz": 3500, "sources": [VALVE]}
        specs["gpu"][gpu] = [{"architecture": "rdna2", "lanes": 512, "clockMHz": [1000, 1600],
                              "memory": "shared", "memoryMTps": [memory, memory], "sources": [VALVE]}]
    for sku in ("Z1", "Z1 Extreme", "Z2", "Z2 A", "Z2 Go", "Z2 Extreme", "AI Z2 Extreme"):
        year = 2023 if sku.startswith("Z1") else 2025
        cpu = add_identity(devices, "cpu", "amd", f"Ryzen {sku}", "amd", year)
        gpu = add_identity(devices, "gpu", "amd", f"Radeon Ryzen {sku} Graphics", "amd", year)
        devices["cpu"][cpu]["integratedGpu"] = gpu
    specs["cpu"]["amd ryzen z1 extreme"] = {
        "architecture": "zen4", "mobile": True, "cores": 8, "threads": 16, "baseMHz": 3300, "maxMHz": 5100,
        "sources": ["https://www.amd.com/en/products/processors/handhelds/ryzen-z-series/z1-series/z1-extreme.html"],
    }
    gpu = "intel uhd graphics 24eu"
    devices["gpu"][gpu].setdefault("aliases", []).append("Intel UHD Graphics 24EU")
    devices["cpu"]["intel n100"]["integratedGpu"] = gpu


def add_host_evidence(devices, specs):
    evidence = json.loads(Path(__file__).with_name("host-evidence.json").read_text(encoding="utf-8"))
    if evidence["sources"]["intel-chart"]["sha256"] != INTEL_SHA:
        raise ValueError("Recheck Intel processor chart extracts")
    specs["hostSources"] = evidence["sources"]
    for cpu, host in evidence["hosts"].items():
        gpu = host["gpu"]
        if cpu not in devices["cpu"] or gpu not in devices["gpu"] or host["memory"] != "shared":
            raise ValueError(f"Invalid host pair {cpu} / {gpu}")
        # Never install a global graphics alias or a default capacity from host facts.
        fields = {k: v for k, v in host.items() if k != "gpu"}
        sources = sorted({source for ids in host["fieldSources"].values() for source in ids})
        specs["gpu"].setdefault(gpu, []).append({
            **fields, "hostCpu": cpu, "evidenceOnly": True,
            "sources": [evidence["sources"][source]["url"] for source in sources],
        })


def generate(techapi, bottleneck, video):
    for name, path in (("techapi", techapi), ("bottleneck", bottleneck), ("video", video)):
        with path.open("rb") as data:
            if hashlib.file_digest(data, "sha256").hexdigest() != PINS[name]:
                raise ValueError(f"Unexpected {name} archive. Review provenance before updating pins.")
    devices = {"cpu": {}, "gpu": {}}
    specs = {"cpu": {}, "gpu": {}, "platforms": {}, "unusable": {"cpu": {}, "gpu": {}}}
    candidates = {}
    adapters = import_cpu(devices, specs, techapi)
    import_gpus(devices, specs, bottleneck, video, candidates)
    import_tech_gpus(devices, specs, techapi, candidates)
    for key, parts in candidates.items():
        specs["gpu"].setdefault(key, parts)
    legacy = json.loads((ROOT / "prototype/performance/reference.v1.json").read_text(encoding="utf-8"))["gpu"]
    for cpu, values in adapters.items():
        if len(values) == 1:
            gpu = next(iter(values))
            if gpu in devices["gpu"] or gpu in legacy:
                devices["cpu"][cpu]["integratedGpu"] = gpu
    add_handheld(devices, specs)
    add_host_evidence(devices, specs)
    for kind in devices:
        for part in devices[kind].values():
            if part.get("aliases"):
                part["aliases"].sort()
    provenance = {
        "license": "CC BY-SA 4.0", "techapi": TECH, "video-card-review": VIDEO, "calculatebottleneck": BOTTLENECK,
        "amd": AMD_Z, "valve": VALVE, "inputs": PINS,
    }
    return ({"provenance": provenance, **devices}, {"provenance": provenance, **specs})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("techapi", type=Path)
    parser.add_argument("bottleneck", type=Path)
    parser.add_argument("video", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    devices, specs = generate(args.techapi, args.bottleneck, args.video)
    for path, data in [("runtime/device-identities.json", devices), ("prototype/performance/specifications.json", specs)]:
        content = json.dumps(data, ensure_ascii=True, sort_keys=True, separators=(",", ":")) + "\n"
        if args.check:
            if content != (ROOT / path).read_text(encoding="utf-8"):
                parser.exit(1, f"Stale {path}\n")
        else:
            (ROOT / path).write_text(content, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
