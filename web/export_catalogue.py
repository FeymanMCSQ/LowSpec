"""Prepare the bounded SQLite serving catalogue, or export cleared rows for D1."""

import argparse
import json
import sqlite3
import subprocess
from contextlib import closing
from itertools import groupby
from pathlib import Path
from uuid import uuid4

from steam_pipeline.inputs import sha256

SCHEMA = Path(__file__).with_name("schema.sql")
POOL_SIZE = 24
BUDGETS = {"any": None, "free": 0, "5": 500, "10": 1000, "20": 2000, "unknown": None}
TABLES = ("titles", "pools", "measurements", "profile_matches", "catalogue")
GAME_SCHEMA = SCHEMA.parents[1] / "prototype" / "game-metadata.sql"


def models(raw):
    values = json.loads(raw) if raw else []
    if isinstance(values, list):
        return set(values)
    return {option["model"] for option in values.get("options", []) if option.get("model")}


def sql_literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, str):
        return "'" + value.replace("\x00", "").replace("'", "''") + "'"
    return str(value)


def write_d1(db, output):
    for table in TABLES:
        for row in db.execute(f"SELECT * FROM {table}"):
            values = ", ".join(map(sql_literal, row))
            output.write(f"INSERT INTO {table} VALUES ({values});\n")


def build(source, dest, revision, mode, expanded_file=None):
    dest.executescript(SCHEMA.read_text(encoding="utf-8"))
    if expanded_file:
        dest.execute("""
            CREATE TABLE release_popularity (
                appid INTEGER PRIMARY KEY, review_rank REAL, review_count INTEGER
            )
        """)
    dest.row_factory = sqlite3.Row
    pools = {}
    light_pools = {}
    genre_set = set()

    def add(target, key, appid):
        members = target.setdefault(key, [])
        if len(members) < POOL_SIZE:
            members.append(appid)

    records = source.execute("""
        SELECT g.appid, g.name, d.price_cents, d.genres, r.source_id, r.cpu, r.gpu,
               r.ram_mib, r.gpu_vram_condition, r.extra_hardware_conditions, d.review_rank, d.review_count
        FROM games AS g
        JOIN discovery.discovery_details AS d USING (appid)
        LEFT JOIN requirements AS r ON r.appid = g.appid AND r.platform = 'windows' AND r.tier = 'minimum'
        WHERE g.windows = 1 AND g.name <> ''
        ORDER BY d.review_rank DESC, d.review_count DESC, g.appid
    """)
    for row in records:
        appid, _, price, genre_json, _, cpu, gpu, ram, _, _, review_rank, review_count = row
        dest.execute("INSERT INTO titles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", row[:10])
        if expanded_file and cpu and gpu and ram is not None:
            dest.execute("INSERT INTO release_popularity VALUES (?, ?, ?)", (appid, review_rank, review_count))
        genres = json.loads(genre_json)
        genre_set.update(genres)
        for genre in ["", *genres]:
            for budget, cap in BUDGETS.items():
                if budget == "any" or (budget == "unknown" and price is None) or (
                    cap is not None and price is not None and price <= cap
                ):
                    scope = ("browse", genre, budget)
                    add(pools, scope, appid)
                    if cpu and gpu and ram is not None and ram <= 8192:
                        add(light_pools, scope, appid)
        for kind, spec in (("cpu", cpu), ("gpu", gpu)):
            for model in models(spec):
                add(pools, (kind, model), appid)

    for scope, popular in sorted(pools.items()):
        light = light_pools.get(scope, [])
        ids = list(dict.fromkeys([*popular[:12], *light, *popular[12:]]))[:POOL_SIZE]
        dest.executemany("INSERT INTO pools VALUES (?, ?, ?)", (
            (json.dumps(scope, ensure_ascii=False, separators=(",", ":")), position, appid)
            for position, appid in enumerate(ids, 1)
        ))

    observations = source.execute("""
        SELECT appid, cpu_model, gpu_model, ram_mib, scenario, average_fps, settings, proof_url
        FROM gaming_observations
        WHERE platform = 'windows' AND cpu_model IS NOT NULL AND gpu_model IS NOT NULL
          AND json_extract(settings, '$.frame_generation') = 0
          AND json_extract(settings, '$.overclocked') = 0
          AND proof_url LIKE 'https://%'
        ORDER BY appid, cpu_model, gpu_model, ram_mib, average_fps DESC, observation_id
    """)
    for key, rows in groupby(observations, key=lambda row: row[:4]):
        _, _, _, _, scenario, fps, settings, url = next(rows)
        observation = json.dumps({**json.loads(settings), "scenario": scenario, "average_fps": fps, "proof_url": url})
        dest.execute("""
            INSERT INTO measurements
            SELECT appid, ?, ?, ?, ? FROM titles WHERE appid = ?
        """, (*key[1:], observation, key[0]))

    if expanded_file:
        dest.commit()
        subprocess.run([
            "node", "--experimental-sqlite", str(SCHEMA.with_name("build-profile-matches.mjs")),
            str(expanded_file),
        ], check=True)
        dest.execute("DROP TABLE release_popularity")
    if mode == "private" and has_game_metadata(source):
        dest.executescript(GAME_SCHEMA.read_text(encoding="utf-8"))
        rows = source.execute("""
            SELECT m.* FROM discovery.game_metadata m
            JOIN games g USING (appid)
            WHERE g.windows = 1 AND g.name <> ''
        """)
        dest.executemany("INSERT INTO game_metadata VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", rows)
    else:
        dest.execute("""
            DELETE FROM titles
            WHERE appid NOT IN (SELECT appid FROM pools)
              AND appid NOT IN (SELECT appid FROM measurements)
              AND appid NOT IN (SELECT appid FROM profile_matches)
        """)
    dest.execute("INSERT INTO catalogue VALUES (1, ?, ?, ?)", (
        revision, mode, json.dumps(sorted(genre_set, key=str.casefold)),
    ))
    dest.commit()
    dest.execute("VACUUM")
    if tuple(dest.execute("PRAGMA quick_check").fetchone()) != ("ok",) or dest.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Serving database failed its integrity checks")


def has_game_metadata(source):
    return source.execute("""
        SELECT 1 FROM discovery.sqlite_schema WHERE type = 'table' AND name = 'game_metadata'
    """).fetchone() is not None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--snapshot", type=Path, help="Snapshot directory. Defaults to dist/current.json.")
    parser.add_argument("--metadata", type=Path, help="Discovery database. Defaults to data/discovery/<snapshot>.sqlite.")
    parser.add_argument("--d1-sql", type=Path, help="Also emit import SQL for a cleared catalogue.")
    parser.add_argument("--approval", type=Path, help="Release record for the exact approved snapshot and discovery index.")
    parser.add_argument("--expand-profiles", action="store_true", help="Evaluate the catalogue for supported integrated profiles using Node.js.")
    args = parser.parse_args()
    snapshot = args.snapshot or Path("dist") / json.loads(Path("dist/current.json").read_text())["snapshot_id"]
    if args.output.exists() or (args.d1_sql and args.d1_sql.exists()):
        parser.error("Output paths must be new files.")
    if args.d1_sql and args.d1_sql.resolve() == args.output.resolve():
        parser.error("SQLite and D1 SQL need different output paths.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_name(f".{args.output.name}.{uuid4().hex}")
    steam = snapshot / "steam.sqlite"
    with closing(sqlite3.connect(steam.resolve().as_uri() + "?mode=ro", uri=True)) as source:
        revision, verified = source.execute("SELECT id, steam_redistribution_verified FROM snapshot").fetchone()
        metadata = args.metadata or Path("data/discovery") / f"{revision}.sqlite"
        if args.approval:
            approval = json.loads(args.approval.read_text(encoding="utf-8"))
            if (
                approval.get("redistribution") != "approved"
                or approval.get("snapshot_id") != revision
                or approval.get("steam_sha256") != sha256(steam)
                or approval.get("discovery_sha256") != sha256(metadata)
            ):
                parser.error("The release record does not match this catalogue and discovery index.")
            verified = True
        if args.d1_sql and not verified:
            parser.error("Redistribution clearance is unresolved. This snapshot can only be packaged for local use.")
        source.execute("ATTACH DATABASE ? AS discovery", (metadata.resolve().as_uri() + "?mode=ro",))
        if has_game_metadata(source) and (args.approval or args.d1_sql):
            parser.error("The enriched metadata is available only for private SQLite evaluation.")
        if source.execute("SELECT snapshot_id FROM discovery.discovery_snapshot").fetchone() != (revision,):
            parser.error("Discovery metadata and catalogue revisions do not match.")
        try:
            with closing(sqlite3.connect(temporary)) as dest:
                build(source, dest, revision, "cleared" if verified and not has_game_metadata(source) else "private",
                      temporary if args.expand_profiles else None)
                if args.d1_sql:
                    with args.d1_sql.open("x", encoding="utf-8") as output:
                        write_d1(dest, output)
            temporary.replace(args.output)
        finally:
            temporary.unlink(missing_ok=True)
    print(args.output)


if __name__ == "__main__":
    main()
