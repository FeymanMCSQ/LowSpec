"""Parse explicit hardware thresholds without assigning a performance tier."""

import json
import re
from decimal import Decimal, ROUND_CEILING
from functools import lru_cache
from pathlib import Path

MEMORY = r"(\d{1,7}(?:[.,]\d{1,2})?)\s*(gib|gb|gbytes?|mib|mb|mbytes?|kib|kb|kbytes?)"
MEMORY_PREFIX = r"(?:(?:at least|min(?:imum)?\.?|>=|≥)\s*)?"
RAM_SUFFIX = r"(?:\s*(?:of\s+)?(?:system\s+)?(?:ram|memory))?"
VRAM_SUFFIX = r"(?:\s*(?:of\s+)?(?:dedicated\s+)?(?:vram|video memory|graphics memory|graphics card|video card|memory))?"
CLOCK = re.compile(r"(?:\b(at least|base(?: clock)?)\s+)?(\d+(?:[.,]\d{1,2})?)\s*(ghz|mhz)\b", re.I)
CPU_CORES = re.compile(r"\b(single|dual|quad|hexa|octa|six|eight|\d{1,2})\s*[- ]?\s*(cores?|threads?)\b", re.I)
CORE_NUMBERS = {"single": 1, "dual": 2, "quad": 4, "hexa": 6, "six": 6, "octa": 8, "eight": 8}
DX_VERSION = r"(?:[5-9]|1[012])(?:\.\d)?[abc]?"
FEATURE_LEVEL = r"(?:9[_.][123]|10[_.][01]|11[_.][01]|12[_.][012])"
DX_API = re.compile(rf"\b(?:direct\s*x|d3d|dx)\s*({DX_VERSION})(?![\w.])", re.I)
DX_FEATURE = re.compile(rf"\b(?:feature\s*level|fl)\s*({FEATURE_LEVEL})(?![\w.])", re.I)
SHADER = re.compile(r"\b(?:pixel\s+|vertex\s+)?shader(?:\s+model)?\s*([2-6](?:\.[0-9])?)[ab]?\s*[+]?", re.I)
GL_API = re.compile(r"\b(opengl|vulkan)\s*(\d\.\d)\s*[+]?", re.I)
BARE_VULKAN = re.compile(r"\bvulkan\b", re.I)
PIPE_MANDATORY_WORD = re.compile(
    r"\b(?:required|mandatory|dedicated|discrete|vulkan|opengl|directx|d3d|dx\s*\d|shader|glsl|feature\s*level|avx2?|sse[234]|ssse3|64[- ]?bit)\b",
    re.I,
)
PIPE_HW_ALTERNATIVE = re.compile(
    r"\b(?:intel|amd|nvidia|ati|geforce|radeon|ryzen|core|athlon|phenom|pentium|celeron|gtx|rtx|gt|gts|rx|hd|uhd|iris|arc|vega|fx|qualcomm|adreno)\b",
    re.I,
)
INSTRUCTION = re.compile(r"\b(sse[234](?:\.[12])?|ssse3|avx2?)\b", re.I)
REQUIRED_SUFFIX = re.compile(r"\s+(?:(?:is|are)\s+)?\(?(?:required|mandatory|minimum)\)?$", re.I)
GENERATION = re.compile(r"\b(\d{1,2})(?:st|nd|rd|th)\s+gen(?:eration)?\b", re.I)
GRAPHICS_MEMORY = re.compile(MEMORY_PREFIX + MEMORY + r"\s*[+]?\s*(?:of\s+)?(?:dedicated\s+)?"
                             r"(?:vram|video memory|graphics memory)\b", re.I)
GRAPHICS_MEMORY_PREFIX = re.compile(r"^" + MEMORY_PREFIX + MEMORY + r"\s*[+]?\s*(?=[,(])", re.I)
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
                        r"(?:intel\s+)?core\s*2\s*(?:duo|quad)|(?:amd\s+)?athlon(?:\s+xp)?|"
                        r"(?:intel\s+)?(?:celeron|pentium(?:\s+[34]|\s+ii|\s+iii|\s+iv)?)", re.I)
VRAM_ONLY = re.compile(MEMORY_PREFIX + MEMORY + r"\s*\+?" + VRAM_SUFFIX, re.I)
VRAM_LAST = re.compile(r"(?:\s+with\s+|\s+|\s*\()(" + MEMORY_PREFIX + MEMORY +
                       r"\s*\+?" + VRAM_SUFFIX + r")\)?$", re.I)
VRAM_LAST_SCOPED = re.compile(
    r"(?:,\s*|\s+with\s+(?:a\s+minimum\s+of\s+)?|\s+vram\s+|\s+@\s*|\s+|\s*\(\s*(?:vram\s+)?)("
    + MEMORY_PREFIX + MEMORY + r"\s*\+?" + VRAM_SUFFIX + r"(?:\s+minimum)?)\)?$",
    re.I,
)
EQUIVALENT_SCOPED = re.compile(
    r"\s*[,;]?\s*\(?(?:(?:or\s+)?(?:(?:amd|intel|nvidia|ati)(?:\s*(?:/|or|,)\s*(?:amd|intel|nvidia|ati))*\s+)?equivalent(?:\s+or\s+(?:better|higher))?"
    r"|or\s+(?:better|higher|above|newer|greater|faster|later|similar|equivalent))\)?\s*\.?$",
    re.I,
)
LEADING_RESOLUTION = re.compile(r"^\d{3,4}\s*[x×]\s*\d{3,4}\s*[;,]?\s*", re.I)
LEADING_CLOCK = re.compile(r"^" + CLOCK.pattern + r"\s+", re.I)
INLINE_CLOCK = re.compile(r"\s+@?\s*" + CLOCK.pattern, re.I)
PAREN_CORES = re.compile(
    r"\(\s*(\d{1,2})\s*(?:cpus?|cores?)(?:\s*,\s*(\d{1,2})\s*threads?)?\s*\)",
    re.I,
)
PAREN_THREADS = re.compile(r"\(\s*(\d{1,2})\s*threads?\s*\)", re.I)
WORD_CORES = re.compile(
    r"\b(single|dual|quad|hexa|octa|six|eight|\d{1,2})[- ]?core\s+processor\b",
    re.I,
)
CORES_TIMES_MHZ = re.compile(r"\(\s*(\d{1,2})\s*\*\s*(\d{3,4})\s*\)")
LEADING_GPU_VRAM = re.compile(
    r"^" + MEMORY_PREFIX + MEMORY + r"\s*(?:of\s+)?(?:dedicated\s+)?(?:vram|video memory|graphics memory)?\s*(?:&|-|:)?\s+(.+)$",
    re.I,
)
TRAILING_PAREN_GPU_CONSTRAINT = re.compile(
    r"\s*\(\s*([^()]*(?:vulkan|opengl|shader\s+model)[^()]*)\s*\)\s*$",
    re.I,
)
TRAILING_MODEL_CLOCK = re.compile(r"\s+@?\s*" + CLOCK.pattern + r"$", re.I)


@lru_cache(maxsize=1)
def _cpu_base_mhz_map():
    """Load documented manufacturer CPU base clocks (MHz) to distinguish descriptive SKU clocks from mandatory thresholds."""
    root = Path(__file__).resolve().parents[1] / "prototype/performance"
    table = {}
    for fname in ("specifications.json", "reference.v1.json"):
        path = root / fname
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            for key, spec in (data.get("cpu") or {}).items():
                if isinstance(spec, dict) and isinstance(spec.get("baseMHz"), (int, float)):
                    table[key] = int(spec["baseMHz"])
    return table


def _is_descriptive_cpu_clock(model_key, mhz, field):
    if field != "clock_mhz" or not model_key:
        return False
    base = _cpu_base_mhz_map().get(model_key)
    return base is not None and mhz <= base + 100


def _clock_constraint(match):
    frequency = Decimal(match[2].replace(",", "."))
    if match[3].lower() == "ghz":
        frequency *= 1000
    if not 0 < frequency <= 12000:
        return None, None
    field = "base_mhz" if (match[1] or "").lower().startswith("base") else "clock_mhz"
    return field, int(frequency.to_integral_value(rounding=ROUND_CEILING))


def merge_gpu_constraints(item, extra):
    """Combine simultaneous GPU minima using the stricter constraint."""
    merged = dict(item)
    for key, value in extra.items():
        if key == "vram_mib" and key in merged:
            merged[key] = max(merged[key], value)
        elif key == "dedicated_memory":
            if value or merged.get(key):
                merged[key] = True
        elif key in ("shader_model", "opengl", "vulkan") and key in merged:
            if Decimal(str(value)) > Decimal(str(merged[key])):
                merged[key] = value
        elif key == "gpu_api" and key in merged:
            try:
                if Decimal(re.match(r"\d+(?:\.\d+)?", str(value))[0]) > Decimal(re.match(r"\d+(?:\.\d+)?", str(merged[key]))[0]):
                    merged[key] = value
            except Exception:
                pass
        else:
            merged[key] = value
    return merged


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
    value = re.sub(r"\b((?:dual|quad)[ -]?core\s+[1-5]\.\d)\s*\(or higher\)", r"\1 GHz", value, flags=re.I)
    key = model(value, "cpu") or model(MODEL_SPEED.sub("", value), "cpu")
    if key:
        return {"model": key}
    lower = value.lower().strip()
    if CPU_FAMILY.fullmatch(lower):
        return {"family": lower}

    constraints = {}
    instructions = list(dict.fromkeys(INSTRUCTION.findall(lower)))
    if instructions:
        constraints["instruction_sets"] = instructions
    generation = GENERATION.search(lower)
    family = GENERATION.sub("", lower).strip()
    if generation and CPU_FAMILY.fullmatch(family):
        return {"family": family, "generation": int(generation[1])}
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
    rest = INSTRUCTION.sub("", CPU_CORES.sub("", CLOCK.sub("", lower, count=1), count=1))
    rest = re.sub(r"\b(?:at least|and|with|supports?|supporting|processor|cpu|minimum|of|or faster)\b|[+(),]", "", rest).strip()
    if CPU_FAMILY.fullmatch(rest):
        constraints["family"] = rest
        rest = ""
    if not constraints:
        return None
    if rest:
        constraints["unparsed"] = True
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


def scoped_cpu(value, model):
    # Strip harmless informational notes like "(MORE DETAILS HERE)" without touching specs.
    cleaned = re.sub(r"\(\s*more details here\s*\)", "", value, flags=re.I).strip()
    # A named model and an explicit instruction are conjuncts within
    # this branch. Do not attach either to the other alternatives.
    if INSTRUCTION.search(cleaned):
        name = INSTRUCTION.sub("", cleaned)
        name = re.sub(r"\b(?:with|and|supports?|required)\b|[+,()]", "", name, flags=re.I).strip()
        if key := model(name, "cpu"):
            return {"model": key, "instruction_sets": list(dict.fromkeys(INSTRUCTION.findall(cleaned.lower())))}
    if generation := GENERATION.search(cleaned):
        item = cpu_option(GENERATION.sub("", cleaned).strip(), model)
        if item and "family" in item:
            return {**item, "generation": int(generation[1])}
    # Check trailing clock BEFORE cpu_option's blind MODEL_SPEED stripping so mandatory
    # thresholds above documented stock baseMHz (e.g. "Intel Core i5-750 @ 4.0 GHz or faster")
    # are strictly preserved, while verified stock SKU clocks (e.g. "i5-7400 CPU @ 3.00GHz") stay descriptive.
    if m := TRAILING_MODEL_CLOCK.search(cleaned):
        field, mhz = _clock_constraint(m)
        if field:
            base_part = cleaned[:m.start()].strip()
            if key := model(base_part, "cpu"):
                if _is_descriptive_cpu_clock(key, mhz, field):
                    return {"model": key}
                return {"model": key, field: mhz}
    if m := CORES_TIMES_MHZ.search(cleaned):
        if m.end() == len(cleaned):
            cores, mhz = int(m[1]), int(m[2])
            if 1 <= cores <= 128 and 0 < mhz <= 12000:
                base_part = cleaned[:m.start()].strip()
                if key := model(base_part, "cpu"):
                    result = {"model": key, "cores": cores}
                    if not _is_descriptive_cpu_clock(key, mhz, "clock_mhz"):
                        result["clock_mhz"] = mhz
                    return result
    # Direct exact model match (no trailing clock present)
    if key := model(cleaned, "cpu"):
        return {"model": key}
    item = cpu_option(cleaned, model)
    if item and item.get("model"):
        # If cpu_option only matched by stripping MODEL_SPEED, re-validate the stripped clock.
        if m := TRAILING_MODEL_CLOCK.search(cleaned):
            field, mhz = _clock_constraint(m)
            if field and not _is_descriptive_cpu_clock(item["model"], mhz, field):
                return {**item, field: mhz}
        return item
    # Recover named CPU models wrapped with inline clock/core/thread annotations
    # while strictly preserving every mandatory clock, core and thread threshold.
    extra = {}
    inline_clocks = []
    candidate = cleaned
    if m := re.match(r"^(\d{1,2})\s+hardware\s+cpu\s+(threads?|cores?)\s*[-–:]\s*(.+)$", candidate, re.I):
        count = int(m[1])
        if not 1 <= count <= 128:
            return item
        field = "threads" if m[2].lower().startswith("thread") else "cores"
        extra[field] = max(extra.get(field, 0), count)
        candidate = m[3].strip()
    if m := LEADING_CLOCK.match(candidate):
        field, mhz = _clock_constraint(m)
        if not field:
            return item
        extra[field] = max(extra.get(field, 0), mhz)
        candidate = candidate[m.end():].strip()
    for mul in CORES_TIMES_MHZ.finditer(candidate):
        cores, mhz = int(mul[1]), int(mul[2])
        if not (1 <= cores <= 128 and 0 < mhz <= 12000):
            return item
        extra["cores"] = max(extra.get("cores", 0), cores)
        inline_clocks.append(("clock_mhz", mhz))
    candidate = CORES_TIMES_MHZ.sub("", candidate)
    for cm in PAREN_CORES.finditer(candidate):
        cores = int(cm[1])
        if not 1 <= cores <= 128:
            return item
        extra["cores"] = max(extra.get("cores", 0), cores)
        if cm[2]:
            threads = int(cm[2])
            if not 1 <= threads <= 128:
                return item
            extra["threads"] = max(extra.get("threads", 0), threads)
    candidate = PAREN_CORES.sub("", candidate)
    for tm in PAREN_THREADS.finditer(candidate):
        threads = int(tm[1])
        if not 1 <= threads <= 128:
            return item
        extra["threads"] = max(extra.get("threads", 0), threads)
    candidate = PAREN_THREADS.sub("", candidate)
    for cm in INLINE_CLOCK.finditer(candidate):
        field, mhz = _clock_constraint(cm)
        if not field:
            return item
        inline_clocks.append((field, mhz))
    candidate = INLINE_CLOCK.sub("", candidate)
    for wm in WORD_CORES.finditer(candidate):
        label = wm[1].lower()
        cores = int(label) if label.isdigit() else CORE_NUMBERS[label]
        if not 1 <= cores <= 128:
            return item
        extra["cores"] = max(extra.get("cores", 0), cores)
    candidate = WORD_CORES.sub("", candidate)
    candidate = re.sub(r"\bcpu\b", "", candidate, flags=re.I)
    candidate = re.sub(r"\s+", " ", candidate).strip(" ,;-")
    if key := model(candidate, "cpu"):
        for field, mhz in inline_clocks:
            if not _is_descriptive_cpu_clock(key, mhz, field):
                extra[field] = max(extra.get(field, 0), mhz)
        return {"model": key, **extra}
    return item


def gpu_option(value, model, scoped=False):
    value = re.sub(r"\b(?:min(?:imum)?\s+)?\d{3,4}\s*x\s*\d{3,4}(?:\s+minimum)?\s+resolution\b", "", value, flags=re.I)
    value = re.sub(r"\band recommended\b.*$", "", value, flags=re.I).strip()
    if scoped and re.match(r"^(?:(?:amd|intel|nvidia|ati)\s+)?equivalent\b", value, re.I):
        return None
    value = re.sub(r"\b(video card|graphics card)\s+must be\s+(" + MEMORY + r")\b",
                   lambda match: match[2] + " video memory", value, flags=re.I)
    if key := model(value, "gpu"):
        return {"model": key}
    if memory := memory_threshold(value):
        return {"vram_mib": memory, **({"dedicated_memory": True} if re.search(r"\bdedicated\b", value, re.I) else {})}
    vram_last = VRAM_LAST_SCOPED if scoped else VRAM_LAST
    if match := vram_last.search(value):
        key = model(value[:match.start()].strip(), "gpu")
        vram_str = re.sub(r"\s+minimum$", "", match[1], flags=re.I).strip() if scoped else match[1]
        quantity = memory_threshold(vram_str)
        if key and quantity:
            return {"model": key, "vram_mib": quantity,
                    **({"dedicated_memory": True} if re.search(r"\bdedicated\b", match[1], re.I) else {})}
    if scoped and (lm := LEADING_GPU_VRAM.match(value)):
        qty = memory_mib(lm)
        rest_model = EQUIVALENT.sub("", lm[3]).strip()
        if qty and (key := model(rest_model, "gpu")):
            return {"model": key, "vram_mib": qty,
                    **({"dedicated_memory": True} if re.search(r"\bdedicated\b", lm[0][:lm.start(3)], re.I) else {})}

    api = DX_API.search(value)
    feature = DX_FEATURE.search(value)
    shader = SHADER.search(value)
    graphics_api = GL_API.search(value)
    bare_vulkan = BARE_VULKAN.search(value) if (scoped and not graphics_api) else None
    memory = GRAPHICS_MEMORY.search(value) or GRAPHICS_MEMORY_PREFIX.search(value)
    rest = value.lower()
    for pattern in (DX_API, DX_FEATURE, SHADER, GL_API, GRAPHICS_MEMORY):
        rest = pattern.sub("", rest, count=1)
    if bare_vulkan:
        rest = BARE_VULKAN.sub("", rest, count=1)
    if memory and memory.re is GRAPHICS_MEMORY_PREFIX:
        rest = GRAPHICS_MEMORY_PREFIX.sub("", rest, count=1)
    strip_words = r"\b(?:or (?:better|more|higher|greater|faster)|with|and|compatible|capable)\b" if scoped else r"\b(?:or (?:better|more|higher|greater|faster)|with|and)\b"
    name = re.sub(strip_words, "", rest).strip(" ,;()")
    remaining_model = model(name, "gpu")
    trailing_vram = None
    if scoped and not remaining_model and (vm := vram_last.search(name)):
        remaining_model = model(name[:vm.start()].strip(), "gpu")
        if remaining_model:
            trailing_vram = (memory_threshold(vm[1]), bool(re.search(r"\bdedicated\b", vm[1], re.I)))
    rest = re.sub(
        r"\b(?:graphics(?: card| adapter)?|gpu|video card|with|support(?:s|ing)?|"
        r"compatible|capable|card|at least|hardware|and|accelerated|level|minimum|of"
        + (r"|required|mandatory" if scoped else r"")
        + r")\b|[+(),;.-]",
        "",
        rest,
    ).strip()
    result = {}
    if remaining_model:
        result["model"] = remaining_model
        if trailing_vram and trailing_vram[0]:
            result["vram_mib"] = trailing_vram[0]
            if trailing_vram[1]:
                result["dedicated_memory"] = True
        rest = ""
    if memory and (quantity := memory_mib(memory)):
        result["vram_mib"] = max(result.get("vram_mib", 0), quantity)
        if "dedicated" in memory[0]:
            result["dedicated_memory"] = True
    if scoped and "vram_mib" in result and re.search(r"\b(?:dedicated|discrete)\b", value, re.I) and not re.search(r"\b(?:integrated|onboard|shared)\b", value, re.I):
        result["dedicated_memory"] = True
        rest = re.sub(r"\b(?:dedicated|discrete)\b", "", rest).strip()
    if api:
        result["gpu_api"] = api[1].lower()
    if feature:
        result["feature_level"] = feature[1].replace(".", "_")
    if shader:
        result["shader_model"] = shader[1]
    if graphics_api:
        result[graphics_api[1].lower()] = graphics_api[2]
    elif bare_vulkan:
        result["vulkan"] = True
    if re.fullmatch(r"(?:any\s+)?(?:integrated|onboard)(?:\s+or\s+dedicated)?", rest):
        result["integrated_allowed"] = True
        rest = ""
    if result and rest:
        result["unparsed"] = True
    if not result:
        return None
    return result


def scoped_gpu(value, model):
    value = re.sub(r"\(\s*more details here\s*\)", "", value, flags=re.I).strip()
    value = LEADING_RESOLUTION.sub("", value).strip()
    value = EQUIVALENT_SCOPED.sub("", value).strip()
    # Keep the memory kind on this adapter only. A shared capacity is
    # distinct from a system RAM minimum.
    if not re.search(r"\bshared\b", value, re.I):
        return gpu_option(value, model, scoped=True)
    # Give the existing GPU parser an explicit memory noun even when other
    # attributes follow it. Keep independent API evidence on partial rows.
    plain, count = re.subn(r"\bshared\s+(?:(?:video |graphics )?memory|vram)\b", "VRAM", value, flags=re.I)
    item = gpu_option(plain, model, scoped=True)
    if (item and not item.get("unparsed") and count == 1 and "vram_mib" in item
            and len(re.findall(MEMORY, value, re.I)) == 1
            and not re.search(r"\bdedicated\b", value, re.I)):
        return {**item, "shared_memory_allowed": True}
    if item:
        api = {key: item[key] for key in ("opengl", "vulkan", "gpu_api", "feature_level") if key in item}
        if api:
            return {**api, "unparsed": True}
    return None


def _slash_item(value, parser, model):
    value = REQUIRED_SUFFIX.sub("", EQUIVALENT.sub("", value.strip()).strip())
    if parser is scoped_cpu:
        # cpu_option consumes only one count. A single slash term can
        # contain both counts, e.g. "4 cores, 8 threads / AVX2".
        counts = list(CPU_CORES.finditer(value))
        if len(counts) == 2 and counts[0][2][0].lower() != counts[1][2][0].lower():
            second = counts[1]
            item = parser(value[:second.start()] + value[second.end():], model)
            extra = parser(second[0], model)
            if item and extra:
                return {**item, **extra}
    return parser(value, model)


def _role(item):
    """Identify competing options without detaching their qualifiers."""
    if item.keys() & {"model", "family", "integrated_allowed"}:
        return "device"
    if "vram_mib" in item:
        return "memory"
    if item.keys() & {"gpu_api", "opengl", "vulkan"}:
        return "api"
    for key in ("cores", "threads", "clock_mhz", "base_mhz", "instruction_sets",
                "feature_level", "shader_model"):
        if key in item:
            return key
    return None


def _slash_options(parts, parser, model):
    """Conjoin different attributes within one explicit OR arm."""
    groups = {}
    unclear = False
    for part in parts:
        item = _slash_item(part, parser, model)
        role = _role(item) if item else None
        if not role:
            unclear = True
            continue
        groups.setdefault(role, []).append(item)

    # One list of competitors can share the other constraints. With two
    # lists we cannot infer pairings or safely manufacture a cross product.
    common, choices = {}, []
    for group in groups.values():
        if len(group) > 1:
            if choices:
                return [], True
            choices = group
        else:
            if (common.keys() & group[0].keys()) - {"unparsed"}:
                return [], True
            common.update(group[0])
    if any((common.keys() & item.keys()) - {"unparsed"} for item in choices):
        return [], True
    if choices:
        return [{**common, **item} for item in choices], unclear
    return [common] if common else [], unclear


@lru_cache(maxsize=20000)
def alternatives(value, kind, model, scoped=False):
    if not value:
        return [], False, False
    if len(value) > 1024:
        # Some snapshots concatenate pages of prose into a hardware field.
        # Retain the source text for review without guessing its clause scope.
        return [], True, False
    value = value.strip().rstrip(".")
    value = (EQUIVALENT_SCOPED if scoped else EQUIVALENT).sub("", value)
    value = re.sub(r"\s+or\s+(?:more|higher|greater|faster|better)\s*[,;–-]\s*(?:for\s+)?"
                   r"(?=(?:amd|intel|nvidia|ati)\b)", " or ", value, flags=re.I)
    value = re.sub(r"(\d\s*(?:gb|mb|ghz|mhz))\s+or\s+(?:more|higher|greater)\b", r"\1", value, flags=re.I)
    if kind == "gpu":
        value = re.sub(r"\s*/pcie/sse2\b", "", value, flags=re.I)
        if re.search(r"\b(?:nvidia|amd|ati|intel)\s*:", value, re.I):
            value = re.sub(r"\b(?:nvidia|amd|ati|intel)\s*:\s*", "", value, flags=re.I)
            if not scoped:
                value = re.sub(r"\s*\|\s*", " or ", value)
    else:
        value = re.sub(r"\bw/ ", "with ", value, flags=re.I)
    if kind == "gpu":
        value = re.sub(r"\bintegrated or dedicated\b|\bdedicated or integrated\b", "integrated", value, flags=re.I)
    parser = cpu_option if kind == "cpu" else gpu_option
    if scoped:
        parser = scoped_cpu if kind == "cpu" else scoped_gpu
        # Normalize harmless informational links, leading display resolution, equivalent phrases, and CJK delimiters.
        value = re.sub(r"\(\s*more details here\s*\)", "", value, flags=re.I).strip()
        if kind == "gpu":
            value = LEADING_RESOLUTION.sub("", value).strip()
        value = EQUIVALENT_SCOPED.sub("", value).strip()
        value = value.replace("、", ", ")
        value = re.sub(r"\s*或\s*", " or ", value)
        if kind == "cpu":
            # Architecture shorthand does not introduce another way to meet
            # a following instruction requirement. Keep the architecture
            # text unresolved, without inventing an empty alternative.
            value = re.sub(r"\b(x86(?:[-_]64)?|x64)\s*/\s*(?=(?:x86(?:[-_]64)?|x64)\b)",
                           r"\1 ", value, flags=re.I)
            if re.search(r"processor\s*\((?:amd|intel)\)\s*:", value, re.I):
                value = re.sub(r"\s*processor\s*\((?:amd|intel)\)\s*:\s*", " or ", value, flags=re.I).strip()
                value = re.sub(r"^or\s+", "", value, flags=re.I)
        else:
            if re.search(r"graphics\s+card\s*\((?:amd|nvidia|intel)\)\s*:", value, re.I):
                value = re.sub(r"\s*graphics\s+card\s*\((?:amd|nvidia|intel)\)\s*:\s*", " or ", value, flags=re.I).strip()
                value = re.sub(r"^or\s+", "", value, flags=re.I)
            value = re.sub(r"\s+or\s+(?:better|higher|greater|newer|faster)\s+(?=with\b)", " ", value, flags=re.I)
            value = re.sub(r"\b(?:amd|nvidia|ati|intel)\s+or\s+(?:amd|nvidia|ati|intel)\s+(?=(?:card|gpu|graphics)\b)", "", value, flags=re.I)
        if "|" in value:
            # A pipe also separates attributes. Never let a model bypass a
            # neighbouring capacity, instruction, core count, clock, API, or dedicated-GPU requirement.
            raw_pipe_parts = [EQUIVALENT_SCOPED.sub("", part.strip()).strip() for part in value.split("|") if part.strip()]
            items = [parser(part, model) for part in raw_pipe_parts]
            if all(item and item.get("model") and not item.get("unparsed") for item in items):
                value = " or ".join(raw_pipe_parts)
            else:
                valid_models = [item for item in items if item and item.get("model") and not item.get("unparsed")]
                bad_pairs = [(part, item) for part, item in zip(raw_pipe_parts, items) if not (item and item.get("model") and not item.get("unparsed"))]
                # If GPU pipe combines valid model(s) with pure mandatory API/Shader constraints
                # (e.g. "Intel HD 4000 | Vulkan required"), conjoin the constraint onto every model.
                # Keep VRAM-only pipes like "6 GB VRAM | GTX 660" unresolved (ambiguous OR vs AND).
                PURE_GPU_API_KEYS = {"vulkan", "opengl", "shader_model", "gpu_api", "feature_level"}
                if (kind == "gpu" and valid_models and bad_pairs
                        and all(it and set(it) <= PURE_GPU_API_KEYS for _, it in bad_pairs)):
                    conjoined = {}
                    for _, it in bad_pairs:
                        conjoined = merge_gpu_constraints(conjoined, it)
                    return [merge_gpu_constraints(m, conjoined) for m in valid_models], False, False
                if "/" in value:
                    # Handle piped slash-lists like "GTX950 / GTX1050 with 2 GB VRAM | R9 270 / RX460 with 2 GB VRAM".
                    combined = []
                    any_unclear = False
                    any_ambig = False
                    for arm in raw_pipe_parts:
                        sub_opts, sub_unclear, sub_ambig = alternatives(arm, kind, model, scoped=True)
                        combined.extend(sub_opts)
                        any_unclear |= sub_unclear
                        any_ambig |= sub_ambig
                    if combined and all(o.get("model") and not o.get("unparsed") for o in combined) and not any_unclear and not any_ambig:
                        return combined, False, False
                bad_parts = [part for part, _ in bad_pairs]
                has_mandatory_attr = any(
                    re.search(MEMORY, bp, re.I) or INSTRUCTION.search(bp) or CPU_CORES.search(bp)
                    or CLOCK.search(bp) or DX_API.search(bp) or DX_FEATURE.search(bp)
                    or GL_API.search(bp) or BARE_VULKAN.search(bp) or SHADER.search(bp)
                    or PIPE_MANDATORY_WORD.search(bp)
                    for bp in bad_parts
                )
                all_look_like_hw_alts = all(bool(PIPE_HW_ALTERNATIVE.search(bp)) for bp in bad_parts)
                if len(valid_models) >= 1 and not has_mandatory_attr and all_look_like_hw_alts:
                    return valid_models, True, False
                return [], True, kind == "gpu" and bool(re.search(MEMORY, value, re.I))
        if ";" in value and not re.search(r"\b(?:recommended|if|required for|depending)\b", value, re.I):
            semi_parts = [EQUIVALENT.sub("", part.strip()).strip() for part in value.split(";") if part.strip()]
            semi_items = [parser(part, model) for part in semi_parts]
            if len(semi_parts) >= 2 and all(item and item.get("model") and not item.get("unparsed") for item in semi_items):
                value = " or ".join(semi_parts)
    common_tail = {}
    if scoped and kind == "gpu":
        # Extract trailing parenthesized mandatory constraints (e.g. "(Support of Vulkan 1.1 required)",
        # "(Vulkan support required)") BEFORE slash or `or` splitting so they attach to every alternative.
        while m := TRAILING_PAREN_GPU_CONSTRAINT.search(value):
            inner = m[1].strip()
            inner_clean = re.sub(r"\b(?:support\s+of|required|mandatory|minimum|min\.?)\b", "", inner, flags=re.I).strip()
            parsed_tail = scoped_gpu(inner_clean, model)
            if parsed_tail and not parsed_tail.get("model") and not parsed_tail.get("unparsed"):
                common_tail = merge_gpu_constraints(common_tail, parsed_tail)
                value = value[:m.start()].strip()
            else:
                break
    if scoped and "/" in value:
        arms = re.split(r"\s+or\s+(?![^()]*\))", value, flags=re.I)
        options = []
        unclear = False
        for arm in arms:
            parts = re.split(r"\s*/\s*(?![^()]*\))", arm)
            branches, unknown = _slash_options(parts, parser, model)
            options.extend(branches)
            unclear |= unknown
        if common_tail:
            options = [merge_gpu_constraints(item, common_tail) for item in options]
        ambiguous = False
        if kind == "gpu":
            ambiguous = unclear and bool(re.search(MEMORY, value, re.I))
            if any("vram_mib" in item for item in options) and not all("vram_mib" in item for item in options):
                ambiguous |= not value.endswith(")") and bool(VRAM_LAST_SCOPED.search(value))
        return options, unclear, ambiguous
    # Preserve the historical parser for approved data.
    parts = re.split(r"(?:\s+or\s+|\s*/\s*)(?![^()]*\))", value, flags=re.I)
    if scoped and kind == "gpu":
        if len(parts) >= 2:
            # Handle comma-separated global VRAM clause like "GTX 1650 Super or RX 5500 XT, with a minimum of 4GB of VRAM".
            # Do NOT match bare space "with" without a comma, which scopes to the final GPU branch only.
            if tm := re.search(r",\s*with\s+(?:a\s+minimum\s+of\s+)?(" + MEMORY_PREFIX + MEMORY + r"\s*\+?" + VRAM_SUFFIX + r"(?:\s+minimum)?)$", parts[-1], re.I):
                tail_text = re.sub(r"\s+minimum$", "", tm[1], flags=re.I).strip()
                if qty := memory_threshold(tail_text):
                    common_tail = merge_gpu_constraints(
                        common_tail,
                        {"vram_mib": qty, **({"dedicated_memory": True} if re.search(r"\bdedicated\b", tail_text, re.I) else {})},
                    )
                    parts[-1] = parts[-1][:tm.start()].strip()
    if scoped and len(parts) == 1:
        # Handle space-concatenated two-vendor alternatives (e.g. "Intel Core i3 - 10100 AMD Ryzen3 3100")
        # ONLY when the single branch fails to parse cleanly and every split arm parses as a clean model.
        single_item = parser(EQUIVALENT.sub("", parts[0]).strip(), model)
        if not (single_item and single_item.get("model") and not single_item.get("unparsed")):
            vendor_split = re.split(
                r"(?<=\S)\s+(?=(?:amd|intel|nvidia|ati)\s+(?:core|ryzen|fx|phenom|athlon|pentium|celeron|geforce|radeon|gtx|rtx|gt|gts|rx|hd|arc|uhd|iris))",
                parts[0],
                flags=re.I,
            )
            if len(vendor_split) >= 2:
                split_items = [parser(EQUIVALENT.sub("", p).strip(), model) for p in vendor_split]
                if all(it and it.get("model") and not it.get("unparsed") for it in split_items):
                    parts = vendor_split
    if scoped and any("," in part for part in parts):
        expanded = []
        for part in parts:
            if "," not in part:
                expanded.append(part)
                continue
            candidates = [item.strip() for item in part.split(",") if item.strip()]
            listed = [parser(EQUIVALENT.sub("", candidate).strip(), model) for candidate in candidates]
            if len(candidates) >= 2 and all(item and item.get("model") and not item.get("unparsed") for item in listed):
                expanded.extend(candidates)
            else:
                expanded.append(part)
        parts = expanded
    elif len(parts) == 1 and "," in value:
        candidates = [item.strip() for item in value.split(",")]
        listed = [parser(candidate, model) for candidate in candidates]
        if all(item and item.get("model") for item in listed):
            parts = candidates
    options = [parser(EQUIVALENT.sub("", item).strip(), model) for item in parts]
    if common_tail:
        options = [merge_gpu_constraints(item, common_tail) if item else None for item in options]
    # A slash between a standalone VRAM threshold and a different kind of
    # restriction is commonly a conjunction, e.g. "1GB VRAM / DirectX 10+".
    # Match the narrow two-clause form and abstain if the other clause is opaque.
    if kind == "gpu" and "/" in value and len(parts) > 1 and not re.search(r"\bor\b", value, re.I):
        standalone_memory = [option for option in options if option and set(option) == {"vram_mib"}]
        if standalone_memory and len(standalone_memory) != len(options):
            if len(options) == 2 and all(options) and not set(options[0]).intersection(options[1]):
                options = [{**options[0], **options[1]}]
            else:
                # Preserve the known adapters even when a trailing memory/API
                # clause cannot be assigned to every branch safely.
                return [option for option in options if option and "model" in option], True, True
    unclear = any(item is None for item in options)
    options = [item for item in options if item is not None]
    vram_scoping = (
        kind == "gpu" and len(parts) > 1 and options and
        any("vram_mib" in item for item in options)
        and not all("vram_mib" in item for item in options)
        and not parts[-1].strip().endswith(")")
        and bool((VRAM_LAST_SCOPED if scoped else VRAM_LAST).search(parts[-1]))
    )
    return options, unclear, bool(vram_scoping)


def encode_options(options, unparsed, common=None):
    if not options and not common:
        return None
    if options and not unparsed and not common and all(set(option) == {"model"} for option in options):
        return sorted({option["model"] for option in options})
    return {"options": options, "unparsed_alternative": unparsed, **(common or {})}
