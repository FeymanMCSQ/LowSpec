"""Private G0 replay. Read pinned local files only and export aggregate counts."""
import argparse
import hashlib
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import subprocess

from steam_pipeline.ingest import appid, source_requirements
from steam_pipeline.inputs import read_lock, obtain, sha256
from steam_pipeline.normalize import requirement_fields
from web.export_catalogue import compatibility_sha256

RELEASE = Path("web/releases")
BUNDLE = json.loads((RELEASE / "bundle.json").read_text())
SNAPSHOT = BUNDLE["snapshot"]
DB = Path("dist", SNAPSHOT, "steam.sqlite")
OUTPUT = Path("docs/reliability/evidence/sources.json")


def replay(script, *args):
    raw = subprocess.check_output(["node", "--experimental-sqlite", "validation/" + script, *args])
    return json.loads(raw)


def compare_sources(db):
    # Presence of a field heading is a triage signal, never a corrected spec.
    selected = dict(db.execute("""
        SELECT appid, source_id FROM requirements
        WHERE platform='windows' AND tier='minimum' ORDER BY appid
    """))
    served = set(row[0] for row in db.execute("SELECT appid FROM games WHERE windows=1 AND name <> ''"))
    ids = set(selected) & served
    observed, overlap, extra = {}, set(), {key: set() for key in ("cpu", "gpu", "ram")}
    source_counts = {}
    for src in read_lock(Path("sources.lock.json"))["sources"]:
        if src["adapter"] not in {"steam_full_market", "nik_davis", "pc_game_benchmarks"}:
            continue
        matches, secondary = set(), set()
        for raw_id, platforms in source_requirements(src, obtain(Path("data/raw"), src)):
            key = appid(raw_id)
            text = platforms.get("windows", {}).get("minimum")
            if not text or key not in served or key in matches:
                continue
            matches.add(key)
            fields, _ = requirement_fields(text)
            present = {kind for kind in extra if fields.get(kind)}
            if key not in observed:
                if selected.get(key) != src["id"]:
                    raise ValueError("First source does not agree with snapshot")
                observed[key] = present
            else:
                overlap.add(key)
                secondary.add(key)
                for kind in present - observed[key]:
                    extra[kind].add(key)
        source_counts[src["id"]] = dict(candidates=len(matches), secondary=len(secondary))
    if set(observed) != ids:
        raise ValueError("Source replay did not match named Windows minimum AppIDs")
    return dict(selectedWindowsMinimum=len(selected), namedWindows=len(served),
                selectedNamedWindowsMinimum=len(ids), selectedOutsideNamedWindows=len(selected)-len(ids),
                missingNamedWindowsMinimum=len(served)-len(ids), bySource=source_counts,
                multiSourceAppIds=len(overlap), additionalLabelAppIds=len(set.union(*extra.values())),
                byFieldOverlapping={kind: len(keys) for kind, keys in extra.items()})


def pairs(stats):
    # The historical validator emits ratios over the covered pairs.
    n = stats["pairs"]
    covered = round(n * stats["numericCoverage"])
    return dict(pairs=n, covered=covered,
                correctDirection=round(covered * (stats["pairwiseRankingAccuracy"] or 0)),
                inBand=round(covered * (stats["intervalContainment"] or 0)))


def audit():
    approval = json.loads((RELEASE / f"{SNAPSHOT}-compatibility.json").read_text())
    if sha256(DB) != approval["steam_sha256"]:
        raise ValueError("Snapshot hash mismatch")
    with closing(sqlite3.connect(DB.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        source_counts = compare_sources(db)
        total, titles = db.execute("SELECT count(*), count(distinct appid) FROM gaming_observations").fetchone()
        eligible = list(db.execute("""
            SELECT appid, cpu_model, gpu_model, ram_mib, count(*), min(average_fps), max(average_fps)
            FROM gaming_observations JOIN games USING (appid)
            WHERE platform='windows' AND cpu_model IS NOT NULL AND gpu_model IS NOT NULL
              AND json_extract(settings, '$.frame_generation')=0 AND json_extract(settings, '$.overclocked')=0
              AND proof_url LIKE 'https://%' AND windows=1 AND name <> ''
            GROUP BY appid, cpu_model, gpu_model, ram_mib
        """))
    with closing(sqlite3.connect("file:.dist/private-recommendations.sqlite?mode=ro", uri=True)) as private:
        if compatibility_sha256(private, "main") != approval["compatibility_sha256"]:
            raise ValueError("Private normalized compatibility inputs differ")
    with closing(sqlite3.connect("file:web/releases/catalogue.sqlite?mode=ro", uri=True)) as public:
        chosen = dict((tuple(row[:4]), row[4]) for row in public.execute("""
            SELECT appid, cpu, gpu, ram_mib, json_extract(observation, '$.average_fps') FROM measurements
        """))
        if chosen != {tuple(row[:4]): row[-1] for row in eligible}:
            raise ValueError("Serving measurement selection changed")
    stats = replay("performance-validation.mjs", DB)
    paths = [Path(".dist/public-complete.sqlite"), RELEASE / "catalogue.sqlite", Path(".dist/private-recommendations.sqlite")]
    history = replay("serving-holdout.mjs", *paths)
    if history[1]["cases"] != history[2]["cases"]:
        raise ValueError("Public/private case predictions disagree")
    return dict(snapshot=SNAPSHOT, steamSha256=approval["steam_sha256"],
                sourceLockSha256LF=hashlib.sha256(Path("sources.lock.json").read_bytes().replace(b"\r\n", b"\n")).hexdigest(),
                compatibilitySha256=approval["compatibility_sha256"],
                requirements=source_counts, observations=dict(imported=total, appIds=titles,
                eligibleRuns=sum(row[4] for row in eligible), servedProfileAppIds=len(eligible),
                groupsWithMultipleRuns=sum(row[4] > 1 for row in eligible),
                groupsCrossing30=sum(row[5] < 30 <= row[6] for row in eligible), fastestSelected=len(chosen)),
                historicalModel=stats["model"],
                integerThroughput={k: pairs(row) for k, row in stats["cpuIntegerThroughput"].items()},
                gpuGamePairs={k: pairs(row) for k, row in stats["gpuGamingRanking"].items()},
                legacyGameplay=stats["independentlyMeasuredGameplay"]["metrics"]["selected"],
                publicPrivateCaseAgreement=len(history[1]["cases"]),
                serving={Path(row["path"]).as_posix(): {k: row[k] for k in ("recommended", "includesWorthTrying", "ramOnly")}
                         for row in history},
                originalServingSha256=sha256(paths[0]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument("--write", action="store_true")
    flags.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = audit()
    if args.check:
        if result != json.loads(OUTPUT.read_text()):
            raise SystemExit("Private replay differs from G0")
        print("Verified private source and legacy aggregate results.")
    elif args.write:
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")
    else:
        print(json.dumps(result, indent=2))
