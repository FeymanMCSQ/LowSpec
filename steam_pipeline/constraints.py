"""Parse explicit hardware thresholds without assigning a performance tier."""

import re
from decimal import Decimal, ROUND_CEILING

MEMORY = r"(\d{1,7}(?:[.,]\d{1,2})?)\s*(gib|gb|gbytes?|mib|mb|mbytes?|kib|kb|kbytes?)"
MEMORY_PREFIX = r"(?:(?:at least|min(?:imum)?\.?|>=|≥)\s*)?"
RAM_SUFFIX = r"(?:\s*(?:of\s+)?(?:system\s+)?(?:ram|memory))?"
VRAM_SUFFIX = r"(?:\s*(?:of\s+)?(?:dedicated\s+)?(?:vram|video memory|graphics memory|memory))?"
CLOCK = re.compile(r"(?:\b(at least|base(?: clock)?)\s+)?(\d+(?:[.,]\d{1,2})?)\s*(ghz|mhz)\b", re.I)
CPU_CORES = re.compile(r"\b(single|dual|quad|hexa|octa|six|eight|\d{1,2})\s*[- ]?\s*(cores?|threads?)\b", re.I)
CORE_NUMBERS = {"single": 1, "dual": 2, "quad": 4, "hexa": 6, "six": 6, "octa": 8, "eight": 8}
DX_VERSION = r"(?:[5-9]|1[012])(?:\.\d)?[abc]?"
FEATURE_LEVEL = r"(?:9[_.][123]|10[_.][01]|11[_.][01]|12[_.][012])"
DX_API = re.compile(rf"\b(?:direct\s*x|d3d|dx)\s*({DX_VERSION})(?![\w.])", re.I)
DX_FEATURE = re.compile(rf"\b(?:feature\s*level|fl)\s*({FEATURE_LEVEL})(?![\w.])", re.I)
DIRECTX_FIELD = re.compile(
    rf"(?:version\s+)?(?:direct\s*x\s*|dx\s*)?({DX_VERSION})(?:\s*\(?{DX_FEATURE.pattern}\)?)?",
    re.I,
)
EQUIVALENT = re.compile(
    r"\s*[,;]?\s*\(?(?:(?:or\s+)?(?:amd\s+|intel\s+|nvidia\s+)?equivalent(?:\s+or\s+better)?"
    r"|or\s+(?:better|higher|above|newer|greater|faster|later|equivalent))\)?\s*\.?$",
    re.I,
)
MODEL_SPEED = re.compile(r"(?:\s+@?\s*\(?\d+(?:[.,]\d+)?\s*(?:ghz|mhz)\)?|\s+\(\d\s*\*\s*\d{3,4}\))$", re.I)
CPU_FAMILY = re.compile(r"(?:intel\s+)?(?:core\s*)?i[3579]|(?:amd\s+)?ryzen\s+[3579]|"
                        r"(?:intel\s+)?core\s*2\s+(?:duo|quad)|(?:amd\s+)?athlon(?:\s+xp)?|"
                        r"(?:intel\s+)?(?:celeron|pentium(?:\s+[34]|\s+ii|\s+iii|\s+iv)?)", re.I)
VRAM_ONLY = re.compile(MEMORY_PREFIX + MEMORY + r"\s*\+?" + VRAM_SUFFIX, re.I)
VRAM_LAST = re.compile(r"(?:\s+with\s+|\s+|\s*\()(" + MEMORY_PREFIX + MEMORY +
                       r"\s*\+?" + VRAM_SUFFIX + r")\)?$", re.I)


def memory_mib(match):
    quantity = Decimal(match[1].replace(",", "."))
    unit = match[2].lower()
    if unit.startswith("g"):
        quantity *= 1024
    elif unit.startswith("k"):
        quantity /= 1024
    return int(quantity.to_integral_value(rounding=ROUND_CEILING)) if 0 < quantity <= 1048576 else None


def memory_threshold(value):
    match = VRAM_ONLY.fullmatch(EQUIVALENT.sub("", value).strip().rstrip("."))
    return memory_mib(match) if match else None


def cpu_option(value, model):
    key = model(value, "cpu") or model(MODEL_SPEED.sub("", value), "cpu")
    if key:
        return {"model": key}
    lower = value.lower().strip()
    if CPU_FAMILY.fullmatch(lower):
        return {"family": lower}

    constraints = {}
    if match := CLOCK.search(lower):
        frequency = Decimal(match[2].replace(",", "."))
        if match[3] == "ghz":
            frequency *= 1000
        if not 0 < frequency <= 12000:
            return None
        field = "base_mhz" if (match[1] or "").startswith("base") else "clock_mhz"
        constraints[field] = int(frequency.to_integral_value(rounding=ROUND_CEILING))
    if match := CPU_CORES.search(lower):
        label = match[1]
        count = int(label) if label.isdigit() else CORE_NUMBERS[label]
        if not 1 <= count <= 128:
            return None
        field = "cores" if match[2].startswith("core") else "threads"
        constraints[field] = count
    rest = CPU_CORES.sub("", CLOCK.sub("", lower, count=1), count=1)
    rest = re.sub(r"\b(?:at least|and|processor|cpu|minimum|of|or faster)\b|[+(),]", "", rest).strip()
    if rest or not constraints:
        return None
    return constraints


def directx_constraint(value):
    value = EQUIVALENT.sub("", value).strip().rstrip(".")
    match = DIRECTX_FIELD.fullmatch(value)
    if match:
        result = {"runtime_api": match[1].lower()}
        if match[2]:
            result["feature_level"] = match[2].replace(".", "_")
        return result
    if match := DX_FEATURE.fullmatch(value):
        return {"feature_level": match[1].replace(".", "_")}
    return {}


def gpu_option(value, model):
    if key := model(value, "gpu"):
        return {"model": key}
    if memory := memory_threshold(value):
        return {"vram_mib": memory}
    if match := VRAM_LAST.search(value):
        key = model(value[:match.start()].strip(), "gpu")
        quantity = memory_threshold(match[1])
        if key and quantity:
            return {"model": key, "vram_mib": quantity}

    api = DX_API.search(value)
    feature = DX_FEATURE.search(value)
    if not (api or feature):
        return None
    rest = DX_FEATURE.sub("", DX_API.sub("", value.lower(), count=1), count=1)
    rest = re.sub(r"\b(?:graphics(?: card| adapter)?|gpu|video card|with|support(?:s|ing)?|"
                  r"compatible|capable|card|at least|hardware|and|accelerated|level)\b|[+(),-]", "", rest).strip()
    if rest:
        return None
    result = {}
    if api:
        result["gpu_api"] = api[1].lower()
    if feature:
        result["feature_level"] = feature[1].replace(".", "_")
    return result


def alternatives(value, kind, model):
    if not value:
        return [], False, False
    value = value.strip().rstrip(".")
    value = EQUIVALENT.sub("", value)
    if kind == "gpu":
        value = re.sub(r"\s*/pcie/sse2\b", "", value, flags=re.I)
    else:
        value = re.sub(r"\bw/ ", "with ", value, flags=re.I)
    # Explicit OR and slash are alternatives only outside parentheses.
    parts = re.split(r"(?:\s+or\s+|\s*/\s*)(?![^()]*\))", value, flags=re.I)
    parser = cpu_option if kind == "cpu" else gpu_option
    if len(parts) == 1 and "," in value:
        candidates = [item.strip() for item in value.split(",")]
        listed = [parser(candidate, model) for candidate in candidates]
        if all(item and item.get("model") for item in listed):
            vendors = {item["model"].split()[0] for item in listed}
            if len(vendors) == len(candidates):
                parts = candidates
    options = [parser(EQUIVALENT.sub("", item).strip(), model) for item in parts]
    # A slash between a standalone VRAM threshold and a different kind of
    # restriction is commonly a conjunction, e.g. "1GB VRAM / DirectX 10+".
    # Match the narrow two-clause form and abstain if the other clause is opaque.
    if kind == "gpu" and "/" in value and len(parts) > 1 and not re.search(r"\bor\b", value, re.I):
        standalone_memory = [option for option in options if option and set(option) == {"vram_mib"}]
        if standalone_memory and len(standalone_memory) != len(options):
            if len(options) == 2 and all(options) and not set(options[0]).intersection(options[1]):
                options = [{**options[0], **options[1]}]
            else:
                return [], True, False
    unclear = any(item is None for item in options)
    options = [item for item in options if item is not None]
    vram_scoping = (
        kind == "gpu" and len(parts) > 1 and options and
        any("vram_mib" in item for item in options)
        and not all("vram_mib" in item for item in options)
        and not parts[-1].strip().endswith(")")
        and bool(VRAM_LAST.search(parts[-1]))
    )
    return options, unclear, bool(vram_scoping)


def encode_options(options, unparsed, common=None):
    if not options and not common:
        return None
    if options and not unparsed and not common and all(set(option) == {"model"} for option in options):
        return sorted({option["model"] for option in options})
    return {"options": options, "unparsed_alternative": unparsed, **(common or {})}
