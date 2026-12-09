"""Conservative parsing of labelled publisher hardware requirements."""

import html
import json
import re
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

from .constraints import (
    EQUIVALENT, MEMORY, MEMORY_PREFIX, RAM_SUFFIX, alternatives, directx_constraint,
    encode_options, memory_mib, memory_threshold,
)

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


def model(name, kind):
    value = normalized_text(name).lower()
    value = re.sub(r"\((?:r|tm)\)|[®™]", "", value).replace("–", "-").replace("‑", "-")
    value = SPACES.sub(" ", value).strip()
    if kind == "cpu":
        value = re.sub(r"^\d{1,2}(?:st|nd|rd|th) gen ", "", value)
        value = re.sub(r"^intel cpu ", "intel ", value)
        value = re.sub(r"\bcore\s*2\s*(duo|quad)\b", r"core 2 \1", value)
        value = re.sub(r"\s+(?:intel|amd)$", "", value)
        value = re.sub(r"(?: @ \d+(?:\.\d+)?\s*(?:ghz|mhz))$", "", value)
        value = re.sub(r" (?:(?:with|w/) (?:amd )?radeon(?: [a-z0-9]+)? graphics|"
                       r"(?:(?:\d+|six|eight|twelve|sixteen)[ -]core )?processor|cpu)$", "", value)
    else:
        value = re.sub(r"^(nvidia|amd|intel) gpu ", r"\1 ", value)
        value = re.sub(r"(?: /pcie/sse2|/pcie/sse2| \(display\))$", "", value)
        value = re.sub(r" (?:mobile|notebook|laptop|\((?:mobile|notebook|laptop)\))$", " laptop gpu", value)
    for pattern, replacement in RULES[kind]:
        match = pattern.fullmatch(value)
        if match:
            result = re.sub(r"\$(\d)", lambda m: match[int(m[1])] or "", replacement)
            return SPACES.sub(" ", result).strip()
    return None


def parse_memory(value):
    value = EQUIVALENT.sub("", value).strip()
    match = re.fullmatch(MEMORY_PREFIX + MEMORY + r"\s*\+?" + RAM_SUFFIX + r"\s*\+?\.?", value, re.I)
    if not match:
        return None
    return memory_mib(match)


def tier_texts(minimum, recommended):
    results = {}
    for default, raw in (("minimum", minimum), ("recommended", recommended)):
        text = flatten(raw)
        if not text:
            continue
        matches = list(TIER.finditer(text))
        if not matches:
            results[default] = text
            continue
        prefix = text[:matches[0].start()].strip()
        if prefix:
            results[default] = prefix
        for i, match in enumerate(matches):
            end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
            value = text[match.end():end].strip()
            if value:
                results[match[1].split()[0].lower()] = value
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


def parse_requirements(text):
    fields, labelled = requirement_fields(text)
    notes = fields.get("notes", "")
    extra_hardware_conditions = bool(CONDITIONAL_HARDWARE.search(notes))
    ram = parse_memory(fields.get("ram", ""))
    if "ram" not in fields and not labelled:
        # Old entries use a comma-separated list. Ignore combined/conditional amounts.
        mentions = list(NAMED_RAM.finditer(text))
        if len(mentions) == 1 and not re.search(r"\b(?:recommended|if|required for|depending)\b", text, re.I):
            ram = memory_mib(mentions[0])
    if extra_hardware_conditions and CONDITIONAL_RAM.search(notes):
        ram = None
    cpu, cpu_unparsed, _ = alternatives(fields.get("cpu"), "cpu", model)
    gpu, gpu_unparsed, vram_condition = alternatives(fields.get("gpu"), "gpu", model)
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
    return {
        "cpu": encode_options(cpu, cpu_unparsed),
        "gpu": encode_options(gpu, gpu_unparsed, directx),
        "ram_mib": ram,
        "gpu_vram_condition": vram_condition,
        "extra_hardware_conditions": extra_hardware_conditions,
    }
