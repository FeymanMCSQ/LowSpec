"""Narrow admission rules for G1a evidence. Identification alone never sets a rate."""
import re

from .recovery import INTEL_SPLITS, NO_TURBO

XE_LP = ("https://www.intel.com/content/www/us/en/docs/oneapi/optimization-guide-gpu/"
         "2023-0/intel-iris-xe-gpu-architecture.html")


def cpu_method(key, part):
    if not all(part.get(f) for f in ("cores", "threads", "baseMHz", "architecture")):
        return None
    arch = part["architecture"]
    if not part.get("maxMHz"):
        if key in NO_TURBO and part.get("boostStatus") == "inapplicable" and arch in {
                "haswell", "broadwell", "skylake", "kaby-lake", "coffee-lake"}:
            return ("skylake" if arch.endswith("-lake") else arch), "documented_no_turbo"
        return None
    if arch in {"piledriver", "steamroller", "zen+", "zen2"}:
        return arch, "existing_family"
    if arch == "raptor-lake" and key in INTEL_SPLITS and part.get("performanceCores"):
        return "golden-cove", "chart_verified_hybrid"
    # Keep mixed and compact-core designs out of the uniform core scenario.
    if (arch == "zen5" and not part["mobile"] and re.fullmatch(r"amd ryzen [579] 9\d{3}(?:x|x3d|f)?", key)
            and part["threads"] == 2 * part["cores"]):
        return arch, "pooled_per_core"
    if (arch == "alder-lake-n" and part.get("performanceCores") == 0 and
            part.get("efficiencyCores") == part["cores"] == part["threads"]):
        return arch, "pooled_per_core"
    return None


def dedicated_family(key, options):
    if len(options) != 1:
        return None
    part = options[0]
    if not (part.get("evidenceOnly") and part.get("memory") == "dedicated" and
            all(part.get(k) for k in ("clockMHz", "lanes", "memoryGBps", "vramMiB"))
            and not part.get("boostStatus")):
        return None
    if part.get("mobile") and not part.get("powerScenario"):
        return None
    arch = part.get("architecture")
    if re.fullmatch(r"intel arc a[357]\d0m?(?: (?:8|16)gb)?", key) and arch == "xe-hpg":
        # The bare A770 spans memory variants. A350 without M is ambiguous.
        return None if key in {"intel arc a770", "intel arc a350"} else arch
    if key.startswith("amd radeon rx "):
        if arch in {"rdna1", "rdna2", "rdna3", "rdna4"}:
            return arch
        if arch == "gcn4" and re.match(r"amd radeon rx [45]\d\d\b", key):
            return "polaris"
        if arch == "gcn5" and key.startswith("amd radeon rx vega "):
            return "vega"
    return None


def apply_hosts(gpus, supplemental, gpu_resources):
    for key, variants in supplemental["gpu"].items():
        for part in variants:
            host = part.get("hostCpu")
            if not host:
                continue
            if part["memory"] != "shared" or part.get("vramMiB") is not None:
                raise ValueError(f"Unexpected host memory evidence for {host}")
            sources = part["sources"].copy()
            if host == "intel core i5-8265u":
                base = gpus[key]["variants"][0]
                lanes = base["lanes"]
                sources.extend(s for s in base["sources"] if s not in sources)
            elif host == "intel n100":
                # Xe-LP has eight FP32 lanes per execution unit.
                lanes = part["executionUnits"] * 8
                sources.append(XE_LP)
                base = {}
            elif host == "amd ryzen 5 9600x":
                lanes = part["lanes"]
                base = {}
            else:
                raise ValueError(f"Unreviewed integrated host {host}")
            # Only use the documented graphics frequency as a scenario endpoint.
            # Do not assign a base clock or infer installed DRAM speed or capacity.
            clock = [part["baseMHz"], part["maxMHz"] or part["graphicsMHz"]]
            rates = list(part.get("memoryMaxMTpsByDimms", part["memoryMaxMTps"]).values())
            memory = [min(rates), max(rates)]
            resources = gpu_resources(lanes, base.get("textureUnits"), base.get("pixelUnits"),
                                      clock, memory, shared=True)
            if part["maxChannels"] == 1:
                resources["bandwidth"][1] /= 2
            gpu = gpus.setdefault(key, {"status": "experimental_derived", "hostOnly": True,
                "measured": {}, "missing": ["measuredGaming", "systemSustainedClocks", "installedMemorySpeed"]})
            gpu.setdefault("hosts", {})[host] = {
                **base, "architecture": part["architecture"], "memory": "shared", "lanes": lanes,
                "maxChannels": part["maxChannels"], "clockMHz": clock, "memoryMTps": memory,
                "sourceAdmission": "host_controller_scenarios", "association": part["association"],
                "sources": sources, "derived": resources,
            }
