"""Rebuild requirements privately against an existing immutable catalogue."""

import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import uuid4

from .build import REQUIREMENT_TEXT_SCHEMA, verify_snapshot
from .ingest import ingest_requirements
from .inputs import obtain, read_lock


def rebuild(snapshot, raw, output, *, legacy=False):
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
    args = cli.parse_args()
    print(json.dumps(rebuild(args.snapshot, args.raw, args.output, legacy=args.legacy_primary), indent=2))


if __name__ == "__main__":
    main()
