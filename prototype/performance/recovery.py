"""Retain independently usable facts without promoting them into comparisons."""

import re

from .architectures import cpu_family, gpu_family, prior_gpu_admission

INTEL_CHART = "https://cdrdv2-public.intel.com/843334/Intel-Core-Comparison.pdf"
INTEL_SHA = "7174e2b12b6147a6564f93ea32348b9bc2ef59e75095a93a8225dc6497a59e8c"
# Page, performance cores, efficiency cores, total threads. These rows
# have no separate low-power cluster. Don't infer threads from core counts.
INTEL_SPLITS = {
    "intel core " + sku: values for values, names in (
        ((1, 8, 16, 24), ["ultra 9 290hx plus"]),
        ((1, 8, 12, 20), ["ultra 7 270hx plus", "ultra 7 265hx", "ultra 7 255hx"]),
        ((1, 6, 8, 14), ["ultra 5 235hx", "ultra 5 245hx"]),
        ((2, 2, 8, 12), ["7 250u", "5 220u"]),
        ((3, 8, 16, 32), ["i9-13950hx", "i9-13900hx"]),
        ((3, 8, 12, 28), ["i7-13850hx"]),
        ((3, 6, 8, 20), ["i9-13900hk", "i7-13700h", "i7-13650hx", "i5-13600hx", "i5-13500hx"]),
        ((3, 6, 4, 16), ["i7-13620h", "i5-13450hx"]),
        ((3, 4, 8, 16), ["i5-13600h", "i5-13500h"]),
        ((3, 4, 4, 12), ["i5-13420h"]),
    ) for sku in names
}
INTEL_BOOST = {
    "intel core ultra 5 235hx": 5100, "intel core ultra 7 265hx": 5300,
    "intel core ultra 5 228v": 4500, "intel core 7 150u": 5400,
    "intel core ultra 5 338h": 4700,
}
INTEL_THREADS = {"intel core ultra 7 255h": 16, "intel core ultra 5 225h": 14}
# Exact rows with "N/A" under Max Turbo Frequency. No generation-wide default.
NO_TURBO = {
    "intel core i3-" + sku: page for page, skus in {
        6: "8100h 8100b 7020u",
        7: "7167u 7130u 7100h 7100u 6157u 6006u",
        8: "6167u 6100h 5157u 5020u 5015u 5010u 5005u",
        9: "4120u 4110m 4030y 4030u 4025u",
    }.items() for sku in skus.split()
}


def valid(value, low, high):
    return type(value) in (int, float) and low <= value <= high


def recover_cpu(key, row, part):
    """Return a partial CPU record. Missing frequencies stay missing."""
    part["evidenceOnly"] = True
    cores, threads = row.get("cores"), row.get("threads")
    if type(cores) is int and valid(cores, 1, 192):
        part["cores"] = cores
    if type(threads) is int and valid(threads, part.get("cores", 1), 192):
        part["threads"] = threads
    p, e = row.get("p_cores"), row.get("e_cores")
    if (type(p) is int and type(e) is int and min(p, e) >= 0 and p + e == part.get("cores")):
        part.update(performanceCores=p, efficiencyCores=e)
    if key in INTEL_SPLITS or key in INTEL_BOOST or key in INTEL_THREADS:
        before = part.copy()
        page = 1 if key in INTEL_THREADS or key == "intel core ultra 5 338h" else 2
        if key in INTEL_SPLITS:
            page, p, e, threads = INTEL_SPLITS[key]
            part.update(cores=p + e, threads=threads, performanceCores=p, efficiencyCores=e)
        if key in INTEL_BOOST:
            part["maxMHz"] = INTEL_BOOST[key]
        if key in INTEL_THREADS:
            part["threads"] = INTEL_THREADS[key]
        part["chartFields"] = sorted(k for k in part if before.get(k) != part[k])
        part["sources"].append(INTEL_CHART + f"#page={page}")
        conflicts = {k: before[k] for k in part["chartFields"] if k in before}
        if conflicts:
            part["supersededTechAPI"] = conflicts
    if key in NO_TURBO:
        if "maxMHz" in part:
            raise ValueError(f"Conflicting turbo evidence for {key}")
        part["boostStatus"] = "inapplicable"
        part["sources"].append(INTEL_CHART + f"#page={NO_TURBO[key]}")
    raw = row.get("architecture")
    family = cpu_family(raw)
    if family:
        part.update(architecture=family, architectureBasis="source family")
    if raw:
        part["reportedArchitecture"] = raw
    return part if any(k in part for k in ("cores", "threads", "baseMHz", "maxMHz", "architecture")) else None


def exact_adapter(text):
    """Only expand specific graphics labels that name a single catalogue option."""
    match = re.fullmatch(r"(?:intel )?iris (pro|plus)(?: graphics)? (\d{3,4})", text, re.I)
    if match:
        return f"intel iris {match[1].lower()} graphics {match[2]}"
    match = re.fullmatch(r"(?:intel )?iris xe(?: graphics)? \((80|96) ?eus?\)", text, re.I)
    if match:
        return f"intel iris xe {match[1]} eu"
    return None


def architecture_fields(raw):
    family = gpu_family(raw)
    fields = {"architecture": family} if family else {}
    if raw and raw != family:
        fields["reportedArchitecture"] = raw
    if not family or not prior_gpu_admission(raw):
        fields["evidenceOnly"] = True
    return fields


def partial_gpu(row, source, tech):
    """One source variant per row. Never mix clocks or capacities across variants."""
    part = {"sources": [source], "sourceId": row["slug"], **architecture_fields(row.get("architecture")),
            "evidenceOnly": True}
    lanes = (row.get("stream_processors") or row.get("cuda_cores")) if tech else row.get("shading_units")
    if type(lanes) is int and valid(lanes, 1, 30000):
        part["lanes"] = lanes
    base, boost = row.get("base_clock_mhz"), row.get("boost_clock_mhz")
    if valid(base, 100, 4000):
        part["baseMHz"] = base
    if valid(boost, part.get("baseMHz", 100), 4000):
        part["maxMHz"] = boost
    elif boost is not None:
        part["rejectedBoost"] = True
    memory = row.get("memory_type") or ""
    if re.fullmatch(r"(?:GDDR[234567]X?|HBM(?:[23]E?)?|(?:LP)?DDR[2345]?[LX]?)", memory, re.I):
        part["memoryType"] = memory.upper()
        # DDR/LPDDR alone doesn't establish a dedicated allocation.
        if memory.upper().startswith(("GDDR", "HBM")):
            part["memory"] = "dedicated"
            capacity = row.get("memory_gb" if tech else "memory_size_gb")
            if valid(capacity, 1 / 1024, 64) and int(capacity * 1024) == capacity * 1024:
                part["vramMiB"] = int(capacity * 1024)
            bandwidth = row.get("memory_bandwidth_gbps")
            if valid(bandwidth, 1, 4000):
                part["memoryGBps"] = [bandwidth, bandwidth]
    if any(k in part for k in ("architecture", "lanes", "baseMHz", "maxMHz", "memoryType")):
        return part
    return None
