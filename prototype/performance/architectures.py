"""Source vocabulary. A recognised family does not imply a calibrated comparison."""

import re


def label(value):
    return " ".join((value or "").casefold().replace('"', "").split())


# These die names appear alongside the family name in the pinned TechAPI rows.
# Retain other die names separately. Product lines such as "Core" span families.
CPU_DIES = {
    "brisbane": "k8", "windsor": "k8", "toledo": "k8", "agena": "k10", "toliman": "k10",
    "deneb": "k10.5", "thuban": "k10.5", "llano": "k10", "richland": "piledriver",
    "trinity": "piledriver", "kaveri": "steamroller", "godavari": "steamroller",
    "bristol ridge": "excavator", "raven ridge": "zen", "pineview": "bonnell",
    "diamondville": "bonnell",
    "mendocino": "zen2", "picasso": "zen+", "strix point": "zen5",
    "yonah": "enhanced-pentium-m",
}
CPU_FAMILIES = {
    "k8", "k10", "k10.5", "bulldozer", "piledriver", "steamroller", "excavator", "bonnell",
    "core 2", "merom", "penryn", "wolfdale", "conroe", "yorkfield", "kentsfield", "allendale",
    "nehalem", "westmere", "sandy bridge", "ivy bridge", "haswell", "broadwell", "skylake",
    "kaby lake", "coffee lake", "whiskey lake", "comet lake", "ice lake", "tiger lake",
    "rocket lake", "alder lake", "alder lake-n", "raptor lake", "meteor lake", "lunar lake",
    "arrow lake", "panther lake", "twin lake-n", "bartlett lake", "wildcat lake", "elkhart lake",
    "apollo lake", "goldmont", "silvermont", "tremont", "gracemont", "airmont", "amber lake",
    "enhanced pentium m",
}
CPU_CANONICAL = {s.replace(" ", "" if s == "core 2" else "-") for s in CPU_FAMILIES}


def cpu_family(value):
    """Return a canonical architecture or platform family, never an IPC proxy."""
    text = label(value)
    head = text.split(" (")[0]
    if text == "meteor lake (arrow lake-h refresh)":
        return None  # Conflicting platform labels in the same input.
    if re.fullmatch(r"zen(?:\+| ?(?:[2345]|3\+|[45]c))?", head):
        return head.replace(" ", "")
    if head in CPU_CANONICAL:
        return head
    if head in {"zen 4 + zen 4c", "zen4+zen4c"}:
        return "zen4+zen4c"
    if head in CPU_DIES:
        return CPU_DIES[head]
    head = re.sub(r" (?:re-)?refresh$", "", head)
    head = re.sub(r"(?:-(?:h[xs]?|s|dt|ps?|y|u(?:9|15|lx)?)| hx)$", "", head)
    head = re.sub(r"(?:-[36]m|-l|(?: qc)? xe)$", "", head)
    if head in CPU_FAMILIES:
        return head.replace(" ", "" if head == "core 2" else "-")
    explicit = re.fullmatch(r"core \((wolfdale|merom|penryn|conroe|yorkfield)\)", text)
    return explicit[1] if explicit else None


GPU_NAMES = {
    "ada lovelace": "ada", "rdna": "rdna1", "rdna 3.5": "rdna35", "rdna3.5": "rdna35",
    "battlemage": "xe2-hpg", "alchemist": "xe-hpg", "maxwell 2.0": "maxwell2",
    "tesla 2.0 | tesla": "tesla", "tesla 2.0": "tesla", "kepler 2.0": "kepler",
    "fermi 2.0": "fermi", "blackwell 2.0": "blackwell2", "ultra-threaded se": "ultra-threaded-se",
    "generation 12.1": "gen12.1",
}
GPU_FAMILIES = {
    "curie", "tesla", "fermi", "kepler", "maxwell", "maxwell1", "maxwell2", "pascal", "volta",
    "turing", "ampere", "ada", "blackwell", "polaris", "vega", "xe-hpg", "xe2-hpg", "xe-lp",
    "gen6", "gen7", "gen75", "gen8", "gen9", "gen95", "gen12.1", "rdna35", "blackwell2",
    "ultra-threaded-se",
}


def gpu_family(value):
    text = label(value)
    match = re.fullmatch(r"(gcn ?[1-5]|terascale ?[1-3]|rdna ?[1-4])(?:\.0)?(?: gen)?(?: \(?(?:28 nm|40 nm|glofo 14lpp)\)?)?", text)
    if match:
        return match[1].replace(" ", "")
    return text if text in GPU_FAMILIES else GPU_NAMES.get(text)


# Preserve the reviewed model boundary even if a formerly rejected spelling
# now normalises to a family represented in gpu.tsv.
def prior_gpu_admission(value):
    text = label(value)
    return text in {
        "kepler", "maxwell", "pascal", "turing", "ampere", "ada lovelace", "blackwell", "polaris",
        "vega", "rdna", "rdna 2", "rdna 3", "rdna 3.5", "rdna 4", "rdna2", "rdna3", "rdna4",
    } or bool(re.match(r"^(gcn [123]|terascale [12]|fermi|tesla|kepler|vega)\b", text))
