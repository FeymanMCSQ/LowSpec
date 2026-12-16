"""Steam AppID joins and measured hardware benchmark aggregation."""

import ast
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from statistics import median

from .inputs import csv_rows
from .normalize import PublisherText, analyse, flatten, model, parse_primary, tier_texts
from .reconcile import PRIORITY, data_row, reconcile

CATALOGUE_FIELDS = ("AppID", "Name", "Windows", "Mac", "Linux", "Genres", "Categories", "Tags")
PLATFORMS = ("windows", "mac", "linux")
BACKENDS = {"CPU", "CUDA", "OPTIX", "HIP", "METAL", "ONEAPI"}
SCENES = ("monster_spm", "junkshop_spm", "classroom_spm")
RAM_NUMERIC = re.compile(r"\d{1,4}(?:\.\d{1,2})?")


def appid(value):
    if re.fullmatch(r"[0-9]{1,10}", value or ""):
        number = int(value)
        if 0 < number <= 4294967295:
            return number
    return None


def pref_label(value):
    return unicodedata.normalize("NFKC", value).strip().lower()


def platform_flag(value):
    if value in ("True", "False"):
        return int(value == "True")
    return None


def ingest_catalogue(db, source, path):
    games = set()
    rows = 0
    missing_names = 0
    with csv_rows(path, CATALOGUE_FIELDS) as csv:
        for row in csv:
            rows += 1
            key = appid(row["AppID"])
            name = (row["Name"] or "").strip() or None
            if not key or key in games:
                raise ValueError(f"Invalid or duplicate catalogue game at CSV record {rows}: {key}")
            missing_names += name is None
            flags = [platform_flag(row[field]) for field in ("Windows", "Mac", "Linux")]
            db.execute("INSERT INTO games VALUES (?, ?, ?, ?, ?, ?)", (key, name, *flags, source["id"]))
            games.add(key)
            labels = {pref_label(label) for label in (
                row["Genres"].split(",") + row["Categories"].split(",") + row["Tags"].split(",")[:8]
            )}
            db.executemany("INSERT INTO preferences VALUES (?, ?)", ((key, label) for label in sorted(labels - {""})))
    return games, {"input_rows": rows, "catalogue_appids": len(games), "missing_names": missing_names}


def nik_tiers(value):
    if not value or value.strip() in {"[]", "{}"}:
        return {}
    parsed = ast.literal_eval(value)
    if not isinstance(parsed, dict):
        raise ValueError("Unexpected Steam requirements structure in Nik Davis CSV")
    return tier_texts(parsed.get("minimum"), parsed.get("recommended"))


def source_requirements(source, path):
    adapter = source["adapter"]
    if adapter == "steam_full_market":
        with csv_rows(path, ("appid", "pc_req_min", "pc_req_rec")) as csv:
            for row in csv:
                yield row["appid"], {
                    "windows": tier_texts(row["pc_req_min"], row["pc_req_rec"]),
                }
    elif adapter == "nik_davis":
        columns = dict(zip(PLATFORMS, ("pc_requirements", "mac_requirements", "linux_requirements")))
        with csv_rows(path, ("steam_appid", *columns.values()), source["member"]) as csv:
            for row in csv:
                yield row["steam_appid"], {platform: nik_tiers(row[field]) for platform, field in columns.items()}
    elif adapter == "pc_game_benchmarks":
        fields = ("steam_appid", "min_cpu", "min_gpu", "min_ram_gb", "rec_cpu", "rec_gpu", "rec_ram_gb")
        with csv_rows(path, fields) as csv:
            for row in csv:
                tiers = {}
                for prefix, tier in (("min", "minimum"), ("rec", "recommended")):
                    cpu, gpu, ram = (row[f"{prefix}_{name}"] for name in ("cpu", "gpu", "ram_gb"))
                    values = [f"{kind}: {flatten(value)}" for kind, value in (("CPU", cpu), ("GPU", gpu)) if value]
                    if ram and RAM_NUMERIC.fullmatch(ram):
                        values.append(f"RAM: {ram} GB")
                    if values:
                        tiers[tier] = PublisherText("\n".join(values), json.dumps([cpu, gpu, ram]))
                yield row["steam_appid"], {"windows": tiers}


def ingest_requirements(db, sources, paths, catalogue, *, legacy=False):
    report = {}
    if not legacy:
        sources = sorted(sources, key=lambda s: (PRIORITY[s["adapter"]], s["id"]))
    for source in sources:
        matching, unmatched, windows_min_appids = set(), set(), set()
        selected, candidates = Counter(), Counter()
        rows = 0
        for raw_key, platforms in source_requirements(source, paths[source["id"]]):
            rows += 1
            key = appid(raw_key)
            if not key:
                continue
            if key not in catalogue:
                unmatched.add(key)
                continue
            matching.add(key)
            for platform, tiers in platforms.items():
                for tier, text in tiers.items():
                    label = f"{platform}_{tier}"
                    candidates[label] += 1
                    if platform == "windows" and tier == "minimum":
                        windows_min_appids.add(key)
                    identity = (key, platform, tier, source["id"])
                    if legacy:
                        parsed = parse_primary(text)
                    else:
                        parsed, evidence = analyse(text)
                        db.execute("INSERT INTO requirement_analysis VALUES (?,?,?,?,?,?)",
                                   (*identity, json.dumps(parsed), json.dumps(evidence)))
                    original = str(text) if legacy and source["adapter"] == "pc_game_benchmarks" else getattr(text, "original", text)
                    db.execute("""
                        INSERT OR IGNORE INTO requirement_text VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, (*identity, original,
                          text, json.dumps(parsed["unresolved_fields"])))
                    cursor = db.execute(
                        """INSERT INTO requirements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(appid, platform, tier) DO NOTHING""",
                        (key, platform, tier, *data_row(source["id"], parsed)),
                    )
                    selected[label] += cursor.rowcount
        report[source["id"]] = {
            "input_rows": rows,
            "matching_catalogue_appids": len(matching),
            "appids_outside_catalogue": len(unmatched),
            "matching_windows_minimum_appids": len(windows_min_appids),
            "candidate_records": dict(candidates),
            "selected_records": dict(selected),
        }
    if not legacy:
        reconcile(db, sources, report)
    return report


def ingest_benchmarks(db, sources, paths):
    cohorts = defaultdict(list)
    seen = {}
    unrecognized = set()
    ambiguous = set()
    total = 0
    for source in sources:
        fields = ("record_id", "device_name", "backend", "blender_version", *SCENES)
        with csv_rows(paths[source["id"]], fields) as csv:
            for row in csv:
                total += 1
                run_id, device, backend, version = (row[key] for key in fields[:4])
                version = version.removesuffix(" LTS")
                if not run_id or backend not in BACKENDS or not re.fullmatch(r"\d+\.\d+\.\d+", version):
                    raise ValueError("Unrecognized benchmark workload")
                scenes = tuple(float(row[scene]) for scene in SCENES)
                if any(not math.isfinite(score) or score <= 0 for score in scenes):
                    raise ValueError(f"Invalid benchmark sample: {run_id}")
                evidence = (device, backend, version, scenes)
                if run_id in seen:
                    if seen[run_id] != evidence:
                        raise ValueError(f"Conflicting benchmark run: {run_id}")
                    continue
                seen[run_id] = evidence
                kind = "cpu" if backend == "CPU" else "gpu"
                key = model(device, kind)
                if not key:
                    unrecognized.add(device)
                    continue
                # The extract identifies a 16 GB-only population for a name shared by two SKUs.
                if row.get("component_id") == "amd-rx9060xt16":
                    ambiguous.add(device)
                    continue
                cohorts[(kind, key, version, backend)].append(sum(scenes))
    rows = [
        (*key, median(scores), len(scores)) for key, scores in sorted(cohorts.items()) if len(scores) >= 3
    ]
    db.executemany("INSERT INTO benchmarks VALUES (?, ?, ?, ?, ?, ?)", rows)
    return {
        "input_runs": total,
        "unique_runs": len(seen),
        "eligible_runs": sum(count for *_, count in rows),
        "cohorts": len(rows),
        "cpu_models": len({key for kind, key, *_ in rows if kind == "cpu"}),
        "gpu_models": len({key for kind, key, *_ in rows if kind == "gpu"}),
        "unrecognized_model_labels": sorted(unrecognized),
        "ambiguous_model_labels": sorted(ambiguous),
    }
