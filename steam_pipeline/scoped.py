"""Track publisher clause scope before projecting onto the existing assessor schema."""

import re

from .constraints import DX_FEATURE, INSTRUCTION, directx_constraint

# The capture spans refer to the stored, tier-specific display text. They never
# become part of the portable requirements table.
OPTIONAL = re.compile(r"\b(?:optional(?:ly)?|recommended|preferred|not (?:needed|required)|no need for)\b", re.I)
CONDITIONAL = re.compile(
    r"\b(?:if|unless|depending|when using|only for|for (?:the )?(?:vr|4k|ray tracing|integrated|laptops?|"
    r"multiplayer|high|ultra|online|local|[0-9]+p)|(?:version|patch|build)\s+\d+.*only|"
    r"(?:legacy|remastered|beta|demo) (?:version|build|only))\b", re.I)
SCENARIO = re.compile(r"\b(?:patch|build|legacy|edition|remaster(?:ed)?|beta|demo|version\s+\d+\.\d+)\b", re.I)
MEMORY_TYPE = re.compile(r"\b(?:shared|dedicated|integrated|onboard|igpu|discrete)\b", re.I)
ALIASES = re.compile(
    r"(?<![\w-])(?:(?P<instruction>(?:cpu )?instruction sets?|cpu features?)|"
    r"(?P<feature>(?:d3d |dx )?feature level)|(?P<gpu>video adapter|graphics processor)|"
    r"(?P<vram>(?:dedicated|shared) (?:video memory|graphics memory|vram)|shared memory)|"
    r"(?P<ram>system ram)|(?P<directx>direct x|direct3d))\s*[:：]\s*", re.I)
EXPLICIT = re.compile(r"(?:(?:cpu )?(?:must support|requires?|support for)\s+)?"
                      r"((?:s?sse[234](?:\.[12])?|avx2?)(?:(?:\s+and\s+|,\s*)(?:s?sse[234](?:\.[12])?|avx2?))*)"
                      r"(?: (?:support )?(?:is )?required)?[.]?", re.I)
CLAUSE_BREAK = re.compile(r"(?<!\d),|,(?!\d)|[;\n(]|\band\b", re.I)
REQUIRED = re.compile(r"\b(?:required|mandatory|minimum|requires?|must)\b", re.I)
REQUIRED_SUFFIX = re.compile(r"\s+(?:is\s+)?(?:required|mandatory|minimum)\.?$", re.I)
RAM_FORMAT = re.compile(r"(\d+(?:[.,]\d+)?\s*(gb|mb))(?:\s+ram)?\s+\2\s+ram\.?", re.I)
SCOPE_WORD = re.compile(r"\b(?:optional|recommended|preferred|minimum|requires?|if|unless|for|only|when|or)\s*$", re.I)


def _labels(text, label):
    matches = list(label.finditer(text))
    if ALIASES.search(text):
        # A more specific heading may include a shorter existing heading.
        matches.extend(ALIASES.finditer(text))
        matches.sort(key=lambda m: (m.start(), -m.end()))
    end = 0
    for match in matches:
        if match.start() >= end:
            yield match
            end = match.end()


def _literal(kind, value):
    if kind == "ram" and (match := RAM_FORMAT.fullmatch(value)):
        # Repeated identical units in a structured export. Mixed units abstain.
        return match[1]
    if kind in ("cpu", "gpu") and len(value) <= 1024:
        if kind == "cpu":
            value = re.sub(r"(?<=\d)\s*\+\s*(?=[gm]hz\b)", " ", value, flags=re.I)
            value = re.sub(r"\((?:r|tm)\)", "", value, flags=re.I)
        elif re.fullmatch(r"(?:any )?(?:integrated|onboard) graphics(?: chip)?", value, re.I):
            value = "integrated"
    return value


def _optional_spans(text, start, end):
    """Bind each modifier to its own clause. Never look through another comma or AND."""
    if not OPTIONAL.search(text, start, end):
        return []
    cuts = list(CLAUSE_BREAK.finditer(text, start, end))
    bounds = [start, *(cut.start() for cut in cuts), end]
    parts = [text[a:b] for a, b in zip(bounds, bounds[1:])]
    optional = [bool(OPTIONAL.search(part)) for part in parts]
    if all(optional) or (optional[0] and not any(REQUIRED.search(p) for p in parts[1:])):
        return []
    if any(flag and not OPTIONAL.sub("", part).strip(" ()\t\n,;.") for flag, part in zip(optional, parts)):
        return []  # A bare "(optional)" modifies the preceding phrase.
    # An OR is not a clause boundary. Do not turn a qualified alternative
    # into an unconditional requirement on its own.
    if any(re.search(r"\b(?:or|with)\s*$", p, re.I) for p in parts):
        return []
    return [(bounds[i], bounds[i + 1]) for i, flag in enumerate(optional) if flag]


def extract(text, label, model):
    fields = {}
    matches = list(_labels(text, label))
    evidence = {"spans": [], "blocked": [], "instructions": [], "memory": None,
                "versioned": bool(SCENARIO.search(text))}
    # An unresolved or optional labelled value still occupies its field. It
    # cannot be silently replaced by a requirement from another snapshot.
    qualifiers = [SCOPE_WORD.search(text[max(0, m.start() - 48):m.start()].split("\n")[-1]) for m in matches]
    previous = None
    starts = [m.start() - (len(q[0]) if q else 0) for m, q in zip(matches, qualifiers)]
    for i, match in enumerate(matches):
        kind = next(k for k, v in match.groupdict().items() if v)
        if kind == "other":
            previous = None
            continue
        start = starts[i]
        end = max(match.end(), starts[i + 1]) if i + 1 < len(matches) else len(text)
        heading = match[0].lower()
        qualifier = qualifiers[i]
        # Preserve offsets even when an optional clause precedes another
        # mandatory one. Parse only the retained parts, in original order.
        removed = _optional_spans(text, match.end(), end)
        kept = []
        cursor = match.end()
        for left, right in removed:
            if left > cursor:
                kept.append((cursor, left))
            cursor = right
        if cursor < end:
            kept.append((cursor, end))
        value = " ".join(" ".join(text[a:b] for a, b in kept).split()).strip(" ,;")
        if removed:
            value = re.sub(r"^and\s+", "", value, flags=re.I)
        scope = text[start:match.end()] + value
        if kind == "directx" and "feature level" in heading:
            kind = "feature"
        if kind == "notes" and EXPLICIT.fullmatch(value) and re.search(r"\brequir|must support", value, re.I):
            kind = "instruction"
        force = "required"
        if qualifier and qualifier[0].strip().lower() == "or" and previous:
            # "CPU: A or CPU: B" is an explicit disjunction. A change of
            # component cannot be represented by the flat assessor.
            if (kind == previous and kind in ("cpu", "gpu") and fields.get(kind)
                    and not OPTIONAL.search(scope) and not CONDITIONAL.search(scope)):
                value = fields.pop(kind) + " or " + value
            else:
                evidence["blocked"].append(previous)
                force = "conditional"
        elif OPTIONAL.search(scope):
            force = "optional"
        elif (CONDITIONAL.search(scope) or re.search(r"\b(?:not supported|not available|not compatible)\b", scope, re.I)
              or (qualifier and qualifier[0].strip().lower() in {"or", "only", "for", "when"})):
            force = "conditional"
        if kind == "notes" and force != "optional":
            # Keep the existing additional-condition guard for prose.
            force = "unresolved"
        spans = [[kind, start if a == match.end() else a, b, force] for a, b in kept]
        if not spans:
            spans = [[kind, start, end, force]]
        span = spans[0]
        previous = kind
        evidence["spans"].extend(sorted(spans + [[kind, a, b, "optional"] for a, b in removed],
                                        key=lambda row: row[1]))
        if force == "optional":
            continue
        if kind == "notes":
            fields[kind] = (fields.get(kind, "") + " " + value).strip()
            continue
        if kind == "instruction":
            if force == "required" and EXPLICIT.fullmatch(value) and INSTRUCTION.search(value):
                evidence["instructions"].extend(INSTRUCTION.findall(value.lower()))
            else:
                span[-1] = "unresolved"
                evidence["blocked"].append(kind)
            continue
        if kind == "feature":
            value = "feature level " + value
        if kind == "vram":
            types = set(word.lower() for word in MEMORY_TYPE.findall(heading + " " + value))
            if (types - {"shared", "dedicated"} or len(types) > 1 or heading.startswith("shared memory")
                    or (evidence["memory"] and types != {evidence["memory"]})):
                force = span[-1] = "conditional"
            elif types:
                evidence["memory"] = next(iter(types))
                value = re.sub(r"\b(?:dedicated|shared)\s*", "", value, flags=re.I).strip()
        if kind == "ram" and MEMORY_TYPE.search(value):
            force = span[-1] = "conditional"
        if kind in ("cpu", "gpu") and len(value) <= 1024:
            # Two explicitly required devices are not alternative adapters.
            parts = re.split(r"\s+and\s+", value, flags=re.I)
            if len(parts) > 1 and all(model(part.strip(), kind) for part in parts):
                force = span[-1] = "unresolved"
        if force in ("conditional", "unresolved"):
            evidence["blocked"].append(kind)
            for row in spans:
                row[-1] = force
            continue
        if removed and kind in ("cpu", "gpu", "ram", "vram"):
            value = REQUIRED_SUFFIX.sub("", value)
        value = _literal(kind, value)
        if kind in fields and fields[kind].casefold() != value.casefold():
            evidence["blocked"].append(kind)
            for row in evidence["spans"]:
                if row[0] == kind and row[3] == "required":
                    row[3] = "conflict"
        fields[kind] = value

    if not matches:
        if OPTIONAL.search(text) or CONDITIONAL.search(text) or MEMORY_TYPE.search(text) and re.search(r"\bram\b", text, re.I):
            evidence["blocked"].append("free_form")
            return {}, True, evidence
        # A typed, unlabelled list can contain exact models. Bare numbers and
        # disk space are never system RAM.
        for kind in ("cpu", "gpu"):
            if len(text) <= 1024:
                names = [part.strip() for part in re.split(r"[\n;]|,(?!\d)", text)
                         if model(part.strip(), kind)]
                if len(names) == 1:
                    fields[kind] = names[0]

    for kind in evidence["blocked"]:
        fields.pop(kind, None)
    if "feature" in fields:
        fl = DX_FEATURE.fullmatch(fields.pop("feature").rstrip("."))
        runtime = directx_constraint(fields.get("directx", ""))
        if not fl or ("feature_level" in runtime and runtime["feature_level"] != fl[1].replace(".", "_")):
            evidence["blocked"].append("feature")
            if "feature_level" in runtime:
                fields["directx"] = runtime.get("runtime_api", "")
        else:
            evidence["feature"] = fl[1].replace(".", "_")
    return fields, bool(matches), evidence


def _options(spec):
    if isinstance(spec, list):
        return {"options": [{"model": name} for name in spec], "unparsed_alternative": False}
    # alternatives() caches the inner dictionaries. Never mutate another
    # game's branches when attaching a common requirement.
    spec = spec or {"options": [], "unparsed_alternative": False}
    return {**spec, "options": [dict(item) for item in spec["options"]]}


def apply_scope(result, evidence):
    blocked = set(evidence["blocked"])
    if evidence["instructions"]:
        cpu = _options(result["cpu"])
        if not cpu["options"] and "cpu" not in blocked:
            cpu["options"].append({})
        for branch in cpu["options"]:
            branch["instruction_sets"] = list(dict.fromkeys(
                [*branch.get("instruction_sets", []), *evidence["instructions"]]))
        result["cpu"] = cpu if cpu["options"] else None
    if evidence.get("feature") or evidence["memory"]:
        gpu = _options(result["gpu"])
        if evidence.get("feature"):
            gpu["feature_level"] = evidence["feature"]
        if evidence["memory"] and gpu.get("vram_mib") and "vram" not in blocked:
            flag = "dedicated_memory" if evidence["memory"] == "dedicated" else "shared_memory_allowed"
            if not gpu["options"] and not gpu["unparsed_alternative"]:
                gpu["options"].append({})
            for branch in gpu["options"]:
                if flag == "shared_memory_allowed" and branch.get("dedicated_memory"):
                    blocked.add("vram")
                else:
                    branch[flag] = True
        result["gpu"] = gpu if gpu["options"] or len(gpu) > 2 else None
    if blocked & {"vram", "gpu"}:
        result["gpu_vram_condition"] = True
    if "ram" in blocked:
        result["ram_mib"] = None
    if blocked:
        result["unresolved_fields"] = sorted(set(result["unresolved_fields"]) | blocked)
        # A deferred field must not suppress an unrelated documented failure.
        # Notes that affect the entire configuration retain the existing guard.
        if "free_form" in blocked:
            result["extra_hardware_conditions"] = True
