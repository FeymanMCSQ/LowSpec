"""Rebuild requirements privately against an existing immutable catalogue."""

import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import uuid4

from .build import REQUIREMENT_TEXT_SCHEMA, verify_snapshot
from .ingest import ingest_requirements
from .inputs import obtain, read_lock, sha256
from .reconcile import data_row


def apply_external_supplement(db, supplement_path, games, report):
    payload = json.loads(supplement_path.read_text(encoding="utf-8"))
    digest = sha256(supplement_path)
    db.execute("""
        CREATE TABLE IF NOT EXISTS external_provenance (
            appid INTEGER NOT NULL REFERENCES games(appid),
            platform TEXT NOT NULL,
            tier TEXT NOT NULL,
            edition TEXT NOT NULL,
            evidence_category TEXT NOT NULL,
            source_id TEXT NOT NULL REFERENCES sources(id),
            source_name TEXT NOT NULL,
            source_url TEXT NOT NULL,
            retrieved_at TEXT NOT NULL,
            confidence TEXT NOT NULL,
            apply_mode TEXT NOT NULL,
            reason TEXT NOT NULL,
            PRIMARY KEY (appid, platform, tier)
        )
    """)
    for src in payload.get("sources", []):
        db.execute(
            "INSERT OR IGNORE INTO sources VALUES (?, ?, ?, ?, ?, ?)",
            (src["id"], payload.get("generatedAt", "2026-12-19"), digest, src["url"], src["license"], src["upstream_rights"]),
        )
        report.setdefault(src["id"], {"applied_fill_missing": 0, "applied_official_refresh": 0, "skipped": 0})

    for entry in payload.get("entries", []):
        appid = int(entry["appid"])
        if appid not in games:
            report[entry["source_id"]]["skipped"] += 1
            continue
        platform = entry["platform"]
        tier = entry["tier"]
        apply_mode = entry["apply_mode"]
        existing = db.execute(
            "SELECT source_id FROM requirements WHERE appid=? AND platform=? AND tier=?",
            (appid, platform, tier),
        ).fetchone()
        if apply_mode == "fill_missing" and existing is not None:
            report[entry["source_id"]]["skipped"] += 1
            continue
        row_vals = data_row(entry["source_id"], entry["parsed"])
        if existing is None:
            db.execute(
                "INSERT INTO requirements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (appid, platform, tier, *row_vals),
            )
            report[entry["source_id"]]["applied_fill_missing"] += 1
            res_reason = "external_fill_missing"
            primary_src = entry["source_id"]
        else:
            db.execute(
                """UPDATE requirements SET source_id=?, cpu=?, gpu=?, ram_mib=?,
                   gpu_vram_condition=?, extra_hardware_conditions=?
                   WHERE appid=? AND platform=? AND tier=?""",
                (*row_vals, appid, platform, tier),
            )
            report[entry["source_id"]]["applied_official_refresh"] += 1
            res_reason = "external_official_refresh"
            primary_src = existing[0]
        db.execute(
            """INSERT OR REPLACE INTO requirement_resolution VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (appid, platform, tier, primary_src, entry["source_id"], res_reason, "[]", json.dumps(["external_official"])),
        )
        db.execute(
            """INSERT OR REPLACE INTO external_provenance VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                appid, platform, tier, entry["edition"], entry["evidence_category"],
                entry["source_id"], entry["source_name"], entry["source_url"],
                entry["retrieved_at"], entry["confidence"], apply_mode, entry["reason"],
            ),
        )


def rebuild(snapshot, raw, output, *, legacy=False, external_supplement=None):
    verify_snapshot(snapshot)
    lock = read_lock(snapshot / "sources.lock.json")
    sources = [source for source in lock["sources"]
               if source["adapter"] in {"steam_full_market", "pc_game_benchmarks", "nik_davis"}]
    paths = {source["id"]: obtain(raw, source) for source in sources}
    if output.exists():
        raise ValueError("Choose a new private SQLite path")
    output.parent.mkdir(parents=True, exist_ok=True)
    staged = output.with_name(f".{output.name}.{uuid4().hex}")
    try:
        with closing(sqlite3.connect(staged)) as db, closing(sqlite3.connect(
            (snapshot / "steam.sqlite").resolve().as_uri() + "?mode=ro", uri=True
        )) as original:
            original.backup(db)
            db.executescript(REQUIREMENT_TEXT_SCHEMA.read_text(encoding="utf-8"))
            with db:
                db.execute("UPDATE snapshot SET steam_redistribution_verified = 0")
                db.execute("DELETE FROM requirements")
                db.execute("DELETE FROM requirement_text")
                db.execute("DELETE FROM requirement_resolution")
                db.execute("DELETE FROM requirement_analysis")
                games = {appid for appid, in db.execute("SELECT appid FROM games")}
                report = ingest_requirements(db, sources, paths, games, legacy=legacy)
                if external_supplement and not legacy:
                    apply_external_supplement(db, external_supplement, games, report)
                if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
                    raise ValueError("Rebuilt requirements failed integrity checks")
        staged.replace(output)
        return report
    finally:
        staged.unlink(missing_ok=True)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("snapshot", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--raw", type=Path, default=Path("data/raw"))
    cli.add_argument("--legacy-primary", action="store_true", help="Reproduce the original approved compatibility inputs")
    cli.add_argument("--external-supplement", type=Path, help="Optional provenance-backed external requirements supplement JSON")
    args = cli.parse_args()
    print(json.dumps(rebuild(args.snapshot, args.raw, args.output, legacy=args.legacy_primary, external_supplement=args.external_supplement), indent=2))


if __name__ == "__main__":
    main()
