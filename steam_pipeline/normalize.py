"""Conservative parsing of labelled publisher hardware requirements."""

import html
import json
import re
import unicodedata
from decimal import Decimal
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path

from .constraints import (
    EQUIVALENT, MEMORY, MEMORY_PREFIX, RAM_SUFFIX, alternatives, directx_constraint,
    encode_options, memory_mib, memory_threshold, merge_gpu_constraints,
)
from .scoped import extract, apply_scope

RULES_PATH = Path(__file__).resolve().parents[1] / "runtime/hardware-rules.json"
RULES = {
    kind: [(re.compile(pattern, re.ASCII), replacement) for pattern, replacement in rules]
    for kind, rules in json.loads(RULES_PATH.read_text()).items()
}
SPACES = re.compile(r"\s+")
FIELDS = {
    "cpu": r"processors?|cpu",
    "gpu": r"graphics(?: card| adapter)?|video card|gpu",
    "ram": r"(?<!video )(?<!graphics )(?<!video card )(?:memory|ram)|system memory",
    "directx": r"directx(?: version| feature level)?",
    "vram": r"vram|(?:dedicated |video card |video |graphics )memory",
    "notes": r"additional notes|notes",
    "other": r"os|operating system|storage|hard (?:disk|drive)(?: space)?|sound(?: card)?|network|vr support|internet",
}
LABEL = re.compile(
    r"(?<![\w-])("
    + "|".join(f"(?P<{field}>{pattern})" for field, pattern in FIELDS.items())
    + r")\s*\*?\s*[:：]\s*",
    re.IGNORECASE,
)
TIER = re.compile(r"(?:^|\n)\s*(minimum|recommended)(?: (?:system )?requirements)?\s*:", re.I)
NAMED_RAM = re.compile(r"(?<![\d.,])" + MEMORY + r"\s*(?:of\s+)?(?:system\s+)?ram\b", re.I)
CONDITIONAL_HARDWARE = re.compile(
    r"\b(?:integrated|dedicated|shared memory|ram|vram|video memory|cpu|gpu|graphics|processor)\b",
    re.I,
)
CONDITIONAL_RAM = re.compile(r"(?<!v)\bram\b|\bsystem memory\b|\bshared\b|"
                             r"\d\s*(?:gb|mb)\b(?!\s*(?:of\s+)?(?:vram|video memory))"
                             r".*\bintegrated\b", re.I)


class PublisherText(str):
    def __new__(cls, text, original):
        value = super().__new__(cls, text)
        value.original = original
        return value


class RequirementHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"style", "script"}:
            self.hidden += 1
        if tag in {"li", "br", "p", "div", "tr", "hr"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in {"style", "script"} and self.hidden:
            self.hidden -= 1
        if tag in {"li", "p", "div", "tr"}:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def flatten(value):
    parser = RequirementHTML()
    parser.feed(html.unescape(value or ""))
    parser.close()
    return normalized_text("".join(parser.parts)).strip()


def normalized_text(value):
    return unicodedata.normalize("NFKC", value.replace("™", "").replace("®", ""))


@lru_cache(maxsize=16000)
def model(name, kind):
    value = normalized_text(name).lower()
    value = re.sub(r"\((?:r|tm)\)|[®™]", "", value).replace("–", "-").replace("‑", "-")
    value = SPACES.sub(" ", value).strip()
    if kind == "cpu":
        value = re.sub(r"^\d{1,2}(?:st|nd|rd|th) gen ", "", value)
        value = re.sub(r"^intel cpu ", "intel ", value)
        value = re.sub(r"\bcore\s*2\s*(duo|quad)\b", r"core 2 \1", value)
        value = re.sub(r"\b(i[3579])\s+[mM](\d{3})\b", r"\1-\2m", value)
        value = re.sub(r"\b(i[3579])\s+(\d{3,5}[a-z]*)\b", r"\1-\2", value)
        value = re.sub(r"\s+(?:intel|amd)$", "", value)
        value = re.sub(r"(?: @ \d+(?:\.\d+)?\s*(?:ghz|mhz))$", "", value)
        value = re.sub(r" (?:(?:with|w/) (?:amd )?radeon(?: [a-z0-9]+)? graphics|"
                       r"(?:(?:\d+|six|eight|twelve|sixteen)[ -]core )?processor|cpu)$", "", value)
    else:
        value = re.sub(r"^(nvidia|amd|intel) gpu ", r"\1 ", value)
        value = re.sub(r"^(nvidia|geforce|nvidia geforce)\s+(\d{3})\s+(gt|gts|gtx|rtx)\b", r"\1 \3 \2", value)
        value = re.sub(r"(?: /pcie/sse2|/pcie/sse2| \(display\))$", "", value)
        value = re.sub(r" (?:mobile|notebook|laptop|\((?:mobile|notebook|laptop)\))$", " laptop gpu", value)
    for pattern, replacement in RULES[kind]:
        match = pattern.fullmatch(value)
        if match:
            result = re.sub(r"\$(\d)", lambda m: match[int(m[1])] or "", replacement)
            return SPACES.sub(" ", result).strip()
    return None


@lru_cache(maxsize=16000)
def scoped_model(name, kind):
    """Scoped model normalization preserving the frozen historical model() comparator."""
    direct = model(name, kind)
    if direct:
        return direct
    value = normalized_text(name).lower()
    value = re.sub(r"\((?:r|tm)\)|[®™]", "", value).replace("–", "-").replace("‑", "-").replace("—", "-")
    initial = SPACES.sub(" ", value).strip()
    value = initial
    if kind == "cpu":
        value = re.sub(r"\bryzen\s*([3579])\s*-?\s*(\d{4}[a-z]*)\b", r"ryzen \1 \2", value)
        value = re.sub(r"\b(i[3579])\s*-\s*(\d{3,5}[a-z]*)\b", r"\1-\2", value)
        value = re.sub(r"\b(core\s*2\s*(?:duo|quad))\s+cpu\s+([eq]\d{4})\b", r"\1 \2", value)
        value = re.sub(r"\bathlon\s+64\s+x2\s+dual[- ]?core\s+(\d{4}\+?)\b", r"athlon 64 x2 \1", value)
        value = re.sub(r"\bphenom\s+(9[56789]\d0)\b", r"phenom x4 \1", value)
        value = re.sub(r"\s+am[23]\+?$", "", value)
    else:
        value = re.sub(r"\b(?:gforce|gefoce|gefroce)\b", "geforce", value)
        value = re.sub(r"\b(?:nividia|nvida)\b", "nvidia", value)
        value = re.sub(r"\b(?:radoen|readon)\b", "radeon", value)
        # Strip trailing "series" ONLY on concrete SKU numbers (never round-hundred generation wildcards like "GTX 700 series" or "HD 4000 series").
        value = re.sub(r"(\b(?:gtx|rtx|gt|gts|rx|hd)\s*\d*[1-9]\d[a-z]*)\s+series$", r"\1", value)
        value = re.sub(r"^(?:amd|ati)\s+(hd\s*\d{4}[a-z]*|r[579]\s*\d{3}[a-z]*)\b", r"amd radeon \1", value)
        value = re.sub(r"^(?:amd|ati)\s+([2-7][4-9][57]0)\b", r"amd radeon hd \1", value)
        value = re.sub(r"^(?:nvidia\s+)?(?:geforce\s+)?([89][4568]00)\s*(gt|gts|gtx\+?)\b", r"nvidia geforce \1 \2", value)
        value = re.sub(r"^(?:nvidia\s+)?geforce\s+(4[678]0|5[5678]0|6[5678]0|7[5678]0|9[5678]0)\b", r"nvidia gtx \1", value)
        value = re.sub(r"^(?:nvidia\s+)?(?:geforce\s+)?450\b", "nvidia gts 450", value)
        value = re.sub(r"^intel\s+integrated\s+graphics\s+(\d{3,4})\b", r"intel hd graphics \1", value)
        value = re.sub(r"\b(gtx|rtx|gt|gts|rx|hd)\s*(\d{3,4})\s*(ti|super|xt)?\b", lambda m: " ".join(p for p in (m[1], m[2], m[3]) if p), value)
    if value == initial:
        return None
    return model(value, kind)


OS_RAM_CLAUSE = re.compile(
    r"(?:^|[,/;(\s]+)" + MEMORY + RAM_SUFFIX
    + r"\s*(?:\(?\s*(?:for\s+|on\s+)?(?:win(?:dows)?\s*)?(?:xp|vista|7|8|10|11)(?:\s*/\s*(?:win(?:dows)?\s*)?(?:vista|7|8|10|11))*\s*\)?)",
    re.I,
)


def parse_memory(value, scoped=False):
    if len(value) > 256:
        return None
    cleaned = EQUIVALENT.sub("", value).strip()
    match = re.fullmatch(MEMORY_PREFIX + MEMORY + r"\s*\+?" + RAM_SUFFIX + r"\s*\+?\.?", cleaned, re.I)
    if match:
        return memory_mib(match)
    if not scoped:
        return None
    # Unambiguous modern-Windows RAM wrappers: "(64-bit)", "(X GB recommended)", repeated unit typos,
    # "or more", or explicit XP-vs-Vista/Win7 pairs (always taking the conservative Vista/Win7+ maximum).
    if re.search(r"\b(?:integrated|shared|vram|video|dedicated|server)\b", cleaned, re.I):
        return None
    normalized = re.sub(r"\bgigs?\s+of\s+ram\b", "GB RAM", cleaned, flags=re.I)
    normalized = re.sub(r"\s*\(\s*64[- ]?bit(?:\s+os)?\s*\)\s*$", "", normalized, flags=re.I)
    normalized = re.sub(r"\s*\([^()]*\brecommended\b[^()]*\)\s*$", "", normalized, flags=re.I)
    normalized = re.sub(r"\s+or\s+more\s*$", "", normalized, flags=re.I)
    normalized = re.sub(r"\b(gb|mb)\s+(?:ram\s+)?\1\s+ram\b", r"\1 RAM", normalized, flags=re.I)
    normalized = re.sub(r"\bram\s+gb\s+ram\b", "GB RAM", normalized, flags=re.I)
    match = re.fullmatch(MEMORY_PREFIX + MEMORY + r"\s*\+?" + RAM_SUFFIX + r"\s*\+?\.?", normalized.strip(), re.I)
    if match:
        return memory_mib(match)
    # Explicit legacy OS-versioned pairs like "1GB Memory (2GB on Vista)" or "1.5 GB (Win XP), 2GB (Win Vista/Win 7)".
    if re.search(r"\b(?:vista|windows\s*7|win\s*7)\b", normalized, re.I) and not re.search(r"\bif\b", normalized, re.I):
        amounts = [memory_mib(m) for m in re.finditer(MEMORY, normalized, re.I)]
        amounts = [a for a in amounts if a]
        if len(amounts) == 2:
            return max(amounts)
    return None


def tier_texts(minimum, recommended):
    results = {}
    for default, raw in (("minimum", minimum), ("recommended", recommended)):
        text = flatten(raw)
        if not text:
            continue
        matches = list(TIER.finditer(text))
        if not matches:
            results[default] = PublisherText(text, raw)
            continue
        prefix = text[:matches[0].start()].strip()
        if prefix:
            results[default] = PublisherText(prefix, raw)
        for i, match in enumerate(matches):
            end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
            value = text[match.end():end].strip()
            if value:
                results[match[1].split()[0].lower()] = PublisherText(value, raw)
    return results


def requirement_fields(text):
    fields = {}
    matches = list(LABEL.finditer(text))
    for i, match in enumerate(matches):
        group = next(key for key, value in match.groupdict().items() if value)
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        value = SPACES.sub(" ", text[match.end():end]).strip(" ,;\n")
        if group == "other":
            continue
        if group == "directx" and "feature level" in match[0].lower():
            value = f"feature level {value}"
        if group == "notes":
            fields[group] = (fields.get(group, "") + " " + value).strip()
        elif group in fields and fields[group] != value:
            fields[group] = ""  # Conflicting repetitions cannot imply a single minimum.
        else:
            fields[group] = value
    return fields, bool(matches)


def parse_primary(text):
    """Reproduce the original, digest-pinned release."""
    fields, labelled = requirement_fields(text)
    return _parse_fields(text, fields, labelled)


def parse_requirements(text):
    return analyse(text)[0]


def analyse(text):
    fields, labelled, evidence = extract(text, LABEL, scoped_model)
    result = _parse_fields(text, fields, labelled, scoped=True)
    apply_scope(result, evidence)
    return result, evidence


def _parse_fields(text, fields, labelled, scoped=False):
    notes = fields.get("notes", "")
    extra_hardware_conditions = bool(CONDITIONAL_HARDWARE.search(notes))
    ram = parse_memory(fields.get("ram", ""), scoped=scoped)
    if "ram" not in fields and not labelled:
        # Old entries use a comma-separated list. Ignore combined/conditional amounts.
        mentions = list(NAMED_RAM.finditer(text))
        if len(mentions) == 1 and not re.search(r"\b(?:recommended|if|required for|depending)\b", text, re.I):
            ram = memory_mib(mentions[0])
    if extra_hardware_conditions and CONDITIONAL_RAM.search(notes):
        ram = None
    if not labelled and not re.search(r"\b(?:recommended|if|required for|depending)\b", text, re.I):
        # Recognize explicitly typed clauses in old unlabelled listings. A bare
        # capacity remains ambiguous between system, graphics and storage.
        clauses = re.split(r"[\n;]|,(?!\d)", text)
        patterns = {"cpu": r"\b(?:processor|dual.core|quad.core|pentium|athlon|ryzen)\b",
                    "gpu": r"\b(?:geforce|radeon|shader model|video memory|vram)\b"}
        for field, pattern in patterns.items():
            candidates = [clause.strip() for clause in clauses if re.search(pattern, clause, re.I)]
            if len(candidates) == 1:
                fields.setdefault(field, candidates[0])
    cpu_text = fields.get("cpu")
    gpu_text = fields.get("gpu")
    transferred_gpu = {}
    if scoped and cpu_text:
        # Handle inline "Video: ..." appended onto Processor line (e.g. Warframe) when GPU field is absent.
        if not gpu_text and (vm := re.search(r"\bvideo\s*:\s*(.+)$", cpu_text, re.I)):
            gpu_text = vm[1].strip()
            cpu_text = cpu_text[:vm.start()].strip(" ,;")
        # Transfer GPU-only Shader Model clauses appended onto CPU via ";" (e.g. Lethal Company) without losing the mandatory check.
        if ";" in cpu_text:
            kept_cpu = []
            for part in cpu_text.split(";"):
                s = part.strip()
                if sm := re.fullmatch(r"shader\s+model\s+([2-6](?:\.[0-9])?)[ab]?\s*[+]?", s, re.I):
                    if "shader_model" not in transferred_gpu or Decimal(sm[1]) > Decimal(transferred_gpu["shader_model"]):
                        transferred_gpu["shader_model"] = sm[1]
                elif s:
                    kept_cpu.append(s)
            if transferred_gpu:
                cpu_text = " ; ".join(kept_cpu)
    model_fn = scoped_model if scoped else model
    cpu, cpu_unparsed, _ = alternatives(cpu_text, "cpu", model_fn, scoped)
    gpu, gpu_unparsed, vram_condition = alternatives(gpu_text, "gpu", model_fn, scoped)
    if transferred_gpu:
        if gpu:
            gpu = [merge_gpu_constraints(item, transferred_gpu) for item in gpu]
        else:
            gpu = [transferred_gpu]
    directx = directx_constraint(fields.get("directx", ""))
    if not directx and re.search(r"\bfeature\s*level\b", fields.get("directx", ""), re.I):
        directx["unparsed_feature_level"] = True
    if "vram" in fields:
        if vram := memory_threshold(fields["vram"]):
            directx["vram_mib"] = vram
            if not fields.get("gpu"):
                gpu = [{"vram_mib": vram}]
        else:
            vram_condition = True
    unresolved = {
        "cpu": fields.get("cpu") and (cpu_unparsed or not cpu or any(item.get("unparsed") for item in cpu)),
        "gpu": fields.get("gpu") and (gpu_unparsed or not gpu or any(item.get("unparsed") for item in gpu) or vram_condition),
        "ram": "ram" in fields and ram is None,
        "directx": fields.get("directx") and not directx_constraint(fields["directx"]),
        "vram": "vram" in fields and memory_threshold(fields["vram"]) is None,
        "notes": extra_hardware_conditions,
        "free_form": text and not labelled,
    }
    processor = encode_options(cpu, cpu_unparsed)
    if scoped and cpu_unparsed and not cpu and re.search(r"[|/]", fields.get("cpu", "")):
        # The assessor can use a missing CPU field for lightweight partial
        # matches. A supplied but ambiguous processor list is not absent.
        processor = {"options": [], "unparsed_alternative": True}
    return {
        "cpu": processor,
        "gpu": encode_options(gpu, gpu_unparsed, directx),
        "ram_mib": ram,
        "gpu_vram_condition": vram_condition,
        "extra_hardware_conditions": extra_hardware_conditions,
        "unresolved_fields": sorted(field for field, is_unresolved in unresolved.items() if is_unresolved),
    }
