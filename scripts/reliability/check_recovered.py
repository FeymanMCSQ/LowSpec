"""Check G1a additions against the two private G0 inputs without regenerating them.

Run python -m scripts.reliability.check_recovered in a checkout with G0 history.
Use check_intel_chart and check_host_sources separately for their source documents.
"""

from collections import Counter, defaultdict
from hashlib import file_digest
import json
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile

from prototype.performance.architectures import cpu_family, gpu_family
from prototype.performance.import_catalogue import canonical
from prototype.performance.recovery import INTEL_BOOST, INTEL_SPLITS, INTEL_THREADS, NO_TURBO

ROOT = Path(__file__).resolve().parents[2]
G0 = "f30bf5a287d317ce7847d9bc51caa00fd84cf63d"
SPECS = "prototype/performance/specifications.json"
DEVICES = "runtime/device-identities.json"


def check(condition, key, field):
    if not condition:
        raise ValueError(f"Unverified G1a evidence for {key} / {field}")


def baseline(path):
    return json.loads(subprocess.check_output(["git", "show", f"{G0}:{path}"], cwd=ROOT))


def sources(provenance):
    tech, video = ROOT / ".dist/source-tech-pinned.zip", ROOT / ".dist/source-video.json"
    for file, name in ((tech, "techapi"), (video, "video")):
        with file.open("rb") as data:
            check(file_digest(data, "sha256").hexdigest() == provenance["inputs"][name], name, "SHA-256")
    index = defaultdict(list)

    def add(source, kind, row):
        if int((row.get("release_date") or "0")[:4]) >= 2006:
            brand = row["manufacturer" if source == "techapi" else "brand"]
            key, _ = canonical(row["name"], brand, kind)
            index[provenance[source], kind, key].append(row)

    with ZipFile(tech) as archive:
        for path in archive.namelist():
            match = re.search(r"/data/(cpu|gpu)/(intel|amd|nvidia)/20\d\d/consumer/[^/]+\.json$", path)
            if match and (row := json.loads(archive.read(path))).get("verified"):
                add("techapi", match[1], row)
    for row in json.loads(video.read_bytes())["data"]:
        if row["segment"] == "consumer":
            add("video-card-review", "gpu", row)

    def lookup(key, part, source=provenance["techapi"], kind="cpu"):
        rows = index[source, kind, key]
        if "sourceId" in part:
            rows = [row for row in rows if row["slug"] == part["sourceId"]]
        check(len(rows) == 1, key, "unique source variant")
        return rows[0]

    return lookup


def cpu(key, part, prior, row, counts):
    fields = dict(cores="cores", threads="threads", performanceCores="p_cores", efficiencyCores="e_cores",
                  baseMHz="base_clock_ghz", maxMHz="boost_clock_ghz")
    check(part.get("evidenceOnly") is True and "sourceId" in part, key, "CPU attribution")
    check(part.keys() - fields.keys() <= {"evidenceOnly", "sources", "sourceId", "mobile", "architecture",
          "architectureBasis", "reportedArchitecture", "chartFields", "boostStatus", "supersededTechAPI"},
          key, "CPU fields")
    check(part["mobile"] is (row["segment"] == "laptop") and set(part["sources"]).intersection(row["source_urls"]),
          key, "CPU source")
    check(part.get("reportedArchitecture") == (row.get("architecture") or None)
          and part.get("architecture") == (cpu_family(row.get("architecture")) or prior.get("architecture")),
          key, "CPU architecture")
    # Allow only the specific exceptions checked by check_intel_chart.
    chart = set(part.get("chartFields", []))
    allowed = {"cores", "threads", "performanceCores", "efficiencyCores"} if key in INTEL_SPLITS else set()
    if key in INTEL_BOOST:
        allowed.add("maxMHz")
    if key in INTEL_THREADS:
        allowed.add("threads")
    check(chart <= allowed and chart <= part.keys() and part.get("boostStatus") ==
          ("inapplicable" if key in NO_TURBO else None), key, "chart scope")
    conflicts = part.get("supersededTechAPI", {})
    check(conflicts.keys() <= chart, key, "superseded fields")
    for field in part.keys() & fields.keys():
        value = part[field]
        raw = row.get(fields[field])
        low, high = (200, 7000) if field.endswith("MHz") else (0 if field.endswith("Cores") else 1, 192)
        check(type(value) is int and low <= value <= high, key, field)
        if field.endswith("MHz") and raw is not None:
            raw = round(raw * 1000)
        if field in chart:
            if field in conflicts or (raw is not None and raw != value):
                check(conflicts.get(field) == raw and value != raw, key, field)
                counts["cpuSupersededValues"] += 1
            counts["cpuChartFieldsSeparate"] += 1
        else:
            check(value == raw, key, field)
            if value != prior.get(field):
                counts["cpuNewNumeric"][field] += 1
    check(part.get("baseMHz", 0) <= part.get("maxMHz", 7000)
          and part.get("performanceCores", 0) <= part.get("cores", 1) <= part.get("threads", 192), key, "CPU bounds")
    if "efficiencyCores" in part:
        check(part["efficiencyCores"] + part["performanceCores"] == part["cores"], key, "core split")


def gpu(key, part, prior, row, tech, counts):
    arch = row.get("architecture")
    check(part.get("architecture") == gpu_family(arch) and
          part.get("reportedArchitecture", part.get("architecture") or "").casefold() == (arch or "").casefold(),
          key, "GPU architecture")
    if prior:
        metadata = {"architecture", "reportedArchitecture", "evidenceOnly", "boostStatus"}
        check(all(prior.get(k) == part.get(k) for k in (part.keys() | prior.keys()) - metadata),
              key, "G0 GPU values")
        if "boostStatus" in part:
            check(part["boostStatus"] == "unknown" and row.get("boost_clock_mhz") is None, key, "unknown boost")
            counts["gpuUnknownBoost"] += 1
        counts["gpuExistingMetadata"] += 1
        return
    check("sourceId" in part and part.get("evidenceOnly") is True, key, "GPU attribution")
    fields = dict(baseMHz="base_clock_mhz", maxMHz="boost_clock_mhz", memoryGBps="memory_bandwidth_gbps",
                  vramMiB="memory_gb" if tech else "memory_size_gb",
                  lanes=("stream_processors" if row.get("stream_processors") else "cuda_cores") if tech else "shading_units")
    check(part.keys() - fields.keys() <= {"architecture", "reportedArchitecture", "memoryType", "memory",
          "sources", "sourceId", "evidenceOnly"}, key, "GPU fields")
    for field in part.keys() & fields.keys():
        value, raw = part[field], row.get(fields[field])
        check(type(raw) in (int, float) and raw > 0, key, field)
        if field == "vramMiB":
            check(type(value) is int and value == raw * 1024 and raw <= 64, key, field)
        elif field == "memoryGBps":
            check(value == [raw, raw] and 1 <= raw <= 4000, key, field)
        elif field == "lanes":
            check(type(value) is int and value == raw <= 30000, key, field)
        else:
            check(value == raw and 100 <= value <= 4000, key, field)
        counts["gpuNewNumeric"][field] += 1
    check(part.get("baseMHz", 0) <= part.get("maxMHz", 4000), key, "GPU clock order")
    if "memoryType" in part:
        check(part["memoryType"] == (row.get("memory_type") or "").upper(), key, "memory type")
        counts["gpuMemoryTypes"] += 1
    if part.keys() & {"memory", "vramMiB", "memoryGBps"}:
        check(part.get("memory") == "dedicated" and part["memoryType"].startswith(("GDDR", "HBM")),
              key, "dedicated memory")
        counts["gpuDedicated"] += 1
    counts["gpuTechVariants" if tech else "gpuVideoVariants"] += 1


def verify(old, current, previous, devices, find):
    provenance = old["provenance"]
    check(provenance == current["provenance"] == devices["provenance"], "catalogue", "G0 pins")
    hosts = json.loads((ROOT / "prototype/performance/host-evidence.json").read_bytes())
    check(current["hostSources"] == hosts["sources"], "host", "sources")
    counts = Counter(cpuNewNumeric=Counter(), gpuNewNumeric=Counter())
    for kind in ("cpu", "gpu"):
        check(old[kind].keys() <= current[kind].keys() <= devices[kind].keys()
              and devices[kind].keys() == previous[kind].keys(), kind, "identities")
        counts[kind + "NewKeys"] = len(current[kind].keys() - old[kind].keys())
    for key, part in current["cpu"].items():
        prior = old["cpu"].get(key, {})
        if part != prior:
            cpu(key, part, prior, find(key, part), counts)
            counts["cpuVariants"] += 1
    for key, variants in current["gpu"].items():
        prior = old["gpu"].get(key, [])
        if variants == prior:
            continue
        check(variants and (not prior or len(variants) == len(prior)), key, "GPU variants")
        check(len({(tuple(p["sources"]), p.get("sourceId"), p.get("hostCpu")) for p in variants})
              == len(variants), key, "duplicate GPU variant")
        for i, part in enumerate(variants):
            if "hostCpu" in part:
                host = hosts["hosts"].pop(part["hostCpu"])
                fields = {k: v for k, v in part.items() if k not in {"sources", "hostCpu", "evidenceOnly"}}
                check(host == dict(fields, gpu=key) and part.get("evidenceOnly") is True, key, "host scope")
                counts["gpuHostVariantsSeparate"] += 1
                continue
            source, = part["sources"]
            row = find(key, part, source, "gpu")
            gpu(key, part, prior[i] if prior else {}, row, source == provenance["techapi"], counts)
    check(not hosts["hosts"], "host", "missing variant")
    for key, variants in current["platforms"].items():
        check(key in devices["cpu"] and len({p["sourceId"] for p in variants}) == len(variants), key, "platform variants")
        for part in variants:
            row = find(key, part)
            check(part == {"sourceId": row["slug"], "graphics": row.get("integrated_graphics") or None,
                           "memorySupport": row.get("memory_support")}, key, "platform data")
            counts["platformGraphics"] += bool(part["graphics"])
            counts["platformMemory"] += bool(part["memorySupport"])
    for key, device in devices["cpu"].items():
        if device == previous["cpu"][key]:
            continue
        adapter = device["integratedGpu"]
        check("integratedGpu" not in previous["cpu"][key] and adapter in devices["gpu"]
              and device == dict(previous["cpu"][key], integratedGpu=adapter), key, "new link")
        # Check the original label independently of the importer's alias expansion.
        raw = find(key, {})["integrated_graphics"].casefold()
        tokens = raw.removeprefix("intel ").replace(" graphics", "").replace("(", "").replace(")", "")
        check(tokens.replace(" ", "") == adapter.removeprefix("intel ").replace(" graphics", "").replace(" ", "")
              and re.fullmatch(r"intel iris (xe (80|96) eu|(plus|pro) graphics \d{3,4})", adapter), key, "iGPU")
        counts["newIntegratedGpuLinks"] += 1
    return dict(counts)


if __name__ == "__main__":
    old = baseline(SPECS)
    report = verify(old, json.loads((ROOT / SPECS).read_bytes()), baseline(DEVICES),
                    json.loads((ROOT / DEVICES).read_bytes()), sources(old["provenance"]))
    print(json.dumps(report, indent=2, sort_keys=True))
