"""Count overlapping unresolved patterns in the selected Windows minimum rows."""

import argparse
import json
import re
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path

from .constraints import CLOCK, CPU_CORES, CPU_FAMILY
from .ingest import appid, source_requirements
from .inputs import HARDWARE_ADAPTERS, obtain, read_lock
from .normalize import requirement_fields

PATTERNS = {
    "cpu": {
        "clock_speed": CLOCK,
        "core_or_thread_count": CPU_CORES,
        "family_only": CPU_FAMILY,
        "named_model_syntax": re.compile(r"\b(?:i[3579][ -]?\d{3,}|ryzen.+\d{4}|fx[ -]?\d{4}|core\s*2\s*(?:duo|quad)\s+[a-z]\d{4})", re.I),
        "instruction_set_or_bitness": re.compile(r"\b(?:sse[234]?|avx2?|x64|x86|(?:32|64)[ -]?bit)\b", re.I),
    },
    "gpu": {
        "video_memory": re.compile(r"\b(?:vram|video memory|\d+(?:[.,]\d+)?\s*(?:gib|gb|mb|mib))\b", re.I),
        "api_or_feature_level": re.compile(r"direct\s*x|\bdx\s*\d+|vulkan|opengl|feature level|shader model", re.I),
        "named_model_syntax": re.compile(r"\b(?:(?:gtx|rtx|gts|mx|rx|r[579]|hd|uhd)\s*\d{3,}|vega +\d+|iris xe)", re.I),
        "generic_integrated_graphics": re.compile(r"\b(?:integrated|onboard|intel hd graphics)\b", re.I),
    },
    "ram": {
        "memory_units_present": re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:gi?b|mi?b|ki?b)\b", re.I),
        "alternatives_or_conditions": re.compile(r"\b(?:if|or|depending|recommended)\b|\d+\s*-\s*\d+", re.I),
    },
}


def resolved(spec, kind):
    if spec is None:
        return False
    if isinstance(spec, list):
        return bool(spec)
    if kind == "gpu":
        return bool(spec.get("options") or
                    (not spec.get("unparsed_alternative") and (spec.get("vram_mib") or spec.get("feature_level"))))
    return any(set(option) - {"family"} for option in spec.get("options", []))


def read_rows(path):
    with closing(sqlite3.connect(f"file:{path.resolve()}?mode=ro", uri=True)) as db:
        return {
            key: (source, json.loads(cpu or "null"), json.loads(gpu or "null"), ram, vram, extra)
            for key, source, cpu, gpu, ram, vram, extra in db.execute(
                "SELECT appid,source_id,cpu,gpu,ram_mib,gpu_vram_condition,extra_hardware_conditions "
                "FROM requirements WHERE platform='windows' AND tier='minimum'"
            )
        }


def audit(lock, raw_directory, before_path, after_path=None):
    before = read_rows(before_path)
    after = read_rows(after_path) if after_path else {}
    seen = set()
    totals = {kind: Counter() for kind in PATTERNS}
    recovered = Counter()
    regressions = Counter()
    for source in lock["sources"]:
        if source["adapter"] in HARDWARE_ADAPTERS | {"fronkon"}:
            continue
        path = obtain(raw_directory, source)
        for raw_id, platforms in source_requirements(source, path):
            key = appid(raw_id)
            if key not in before or key in seen or before[key][0] != source["id"]:
                continue
            text = platforms.get("windows", {}).get("minimum")
            if not text:
                continue
            seen.add(key)
            _, cpu, gpu, ram, vram, extra = before[key]
            baseline = {"cpu": resolved(cpu, "cpu"), "gpu": resolved(gpu, "gpu") and not vram, "ram": ram is not None}
            if after:
                _, cpu, gpu, ram, vram, _ = after[key]
                latest = {"cpu": resolved(cpu, "cpu"), "gpu": resolved(gpu, "gpu") and not vram, "ram": ram is not None}
                for kind in PATTERNS:
                    recovered[kind] += not baseline[kind] and latest[kind]
                    regressions[kind] += baseline[kind] and not latest[kind]
            fields, _ = requirement_fields(text)
            for kind, patterns in PATTERNS.items():
                if baseline[kind]:
                    continue
                count = totals[kind]
                count["unresolved_records"] += 1
                value = fields.get(kind, "")
                if not value:
                    count["missing_or_unlabelled_field"] += 1
                if kind == "gpu" and vram:
                    count["legacy_vram_unassessed"] += 1
                if extra:
                    count["additional_hardware_notes"] += 1
                matched = False
                for name, pattern in patterns.items():
                    matches = pattern.fullmatch(value) if name == "family_only" else pattern.search(value)
                    if matches:
                        count[name] += 1
                        matched = True
                if value and not matched:
                    count["other_labelled_expression"] += 1
    if set(before) != seen or (after and set(after) != seen):
        raise ValueError("Audit did not observe the same Windows minimum AppIDs in the raw files and snapshots")
    return {"windows_minimum_records": len(seen),
            "baseline_overlapping_patterns": {key: dict(value.most_common()) for key, value in totals.items()},
            "newly_structured_by_component": dict(recovered), "regressions_by_component": dict(regressions)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("--after", type=Path)
    parser.add_argument("--lock", default=Path("sources.lock.json"), type=Path)
    parser.add_argument("--raw", default=Path("data/raw"), type=Path)
    args = parser.parse_args()
    print(json.dumps(audit(read_lock(args.lock), args.raw, args.baseline, args.after), indent=2))


if __name__ == "__main__":
    main()
