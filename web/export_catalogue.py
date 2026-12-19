"""Prepare a SQLite serving catalogue, or export cleared rows for D1."""

import argparse
import hashlib
import json
import re
import sqlite3
import subprocess
import unicodedata
from contextlib import closing
from itertools import groupby
from pathlib import Path
from uuid import uuid4

from steam_pipeline.inputs import sha256

SCHEMA = Path(__file__).with_name("schema.sql")
CLASSIFICATIONS_FILE = Path(__file__).with_name("catalogue-classifications.json")
POOL_SIZE = 24
BUDGETS = {"any": None, "free": 0, "5": 500, "10": 1000, "20": 2000, "unknown": None}
TABLES = ("titles", "pools", "measurements", "profile_matches", "catalogue")
GAME_SCHEMA = SCHEMA.parents[1] / "prototype" / "game-metadata.sql"
DISCOVERY_SCHEMA = SCHEMA.with_name("full-discovery.sql")
FULL_TABLES = ("requirement_groups", "discovery_titles")
COMPATIBILITY_INPUTS = """
    SELECT d.appid, g.source_id, g.cpu, g.gpu, g.ram_mib,
           g.gpu_vram_condition, g.extra_hardware_conditions, g.era
    FROM {schema}.discovery_titles d
    JOIN {schema}.requirement_groups g USING (group_id)
"""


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
    complete = db.execute("SELECT 1 FROM sqlite_schema WHERE name='discovery_titles'").fetchone()
    if complete:
        output.write(DISCOVERY_SCHEMA.read_text(encoding="utf-8") + "\n")
    for table in (*TABLES, *(FULL_TABLES if complete else ())):
        for row in db.execute(f"SELECT * FROM {table}"):
            values = ", ".join(map(sql_literal, row))
            output.write(f"INSERT INTO {table} VALUES ({values});\n")


def compatibility_sha256(source, schema="compatibility"):
    digest = hashlib.sha256()
    for row in source.execute(COMPATIBILITY_INPUTS.format(schema=schema) + " ORDER BY d.appid"):
        digest.update((json.dumps(tuple(row), separators=(",", ":")) + "\n").encode("utf-8"))
    return digest.hexdigest()


def export_measurements(source, dest):
    observations = source.execute("""
        SELECT appid, cpu_model, gpu_model, ram_mib, scenario, average_fps, settings, proof_url
        FROM gaming_observations
        WHERE platform = 'windows' AND cpu_model IS NOT NULL AND gpu_model IS NOT NULL
          AND json_extract(settings, '$.frame_generation') = 0
          AND json_extract(settings, '$.overclocked') = 0
          AND proof_url LIKE 'https://%'
        ORDER BY appid, cpu_model, gpu_model, ram_mib, observation_id
    """)
    for key, rows in groupby(observations, key=lambda row: row[:4]):
        runs = [{**json.loads(settings), "scenario": scenario, "average_fps": fps, "proof_url": url}
                for _, _, _, _, scenario, fps, settings, url in rows]
        observation = json.dumps({"runs": runs}, allow_nan=False)
        dest.execute("""
            INSERT INTO measurements
            SELECT appid, ?, ?, ?, ? FROM titles WHERE appid = ?
        """, (*key[1:], observation, key[0]))


def build(source, dest, revision, mode, expanded_file=None, complete=False, compatibility=False):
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
    groups = {}
    dates = {}
    if complete:
        dest.executescript(DISCOVERY_SCHEMA.read_text(encoding="utf-8"))
        if has_game_metadata(source):
            dates = dict(source.execute("SELECT appid, release_date FROM discovery.game_metadata WHERE release_date IS NOT NULL"))

    def add(target, key, appid):
        members = target.setdefault(key, [])
        if len(members) < POOL_SIZE:
            members.append(appid)

    minimums = COMPATIBILITY_INPUTS.format(schema="compatibility") if compatibility else """
        SELECT appid, source_id, cpu, gpu, ram_mib, gpu_vram_condition,
               extra_hardware_conditions, NULL AS era
        FROM requirements WHERE platform = 'windows' AND tier = 'minimum'
    """
    records = source.execute(f"""
        SELECT g.appid, g.name, d.price_cents, d.genres, r.source_id, r.cpu, r.gpu,
               r.ram_mib, r.gpu_vram_condition, r.extra_hardware_conditions, d.review_rank, d.review_count, r.era
        FROM games AS g
        JOIN discovery.discovery_details AS d USING (appid)
        LEFT JOIN ({minimums}) AS r ON r.appid = g.appid
        WHERE g.windows = 1 AND g.name <> ''
        ORDER BY d.review_rank DESC, d.review_count DESC, g.appid
    """)
    for position, row in enumerate(records, 1):
        appid, name, price, genre_json, _, cpu, gpu, ram, _, _, review_rank, review_count, era = row
        if compatibility and era is None:
            raise ValueError(f"Approved compatibility inputs are missing AppID {appid}")
        dest.execute("INSERT INTO titles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", row[:10])
        if complete:
            if era is None:
                year = re.search(r"\b(19\d{2}|20\d{2})\b", dates.get(appid, ""))
                era = (1 if int(year[1]) <= 2011 else 2 if int(year[1]) <= 2019 else 0) if year else 0
            components = (*row[4:10], era if cpu and "clock_mhz" in cpu else 0)
            identifier = groups.get(components)
            if identifier is None:
                identifier = len(groups) + 1
                groups[components] = identifier
                dest.execute("INSERT INTO requirement_groups VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (identifier, *components))
            dest.execute("INSERT INTO discovery_titles VALUES (?, ?, ?, ?, ?, ?)", (
                appid, identifier, position, unicodedata.normalize("NFKC", name).lower(), price, genre_json,
            ))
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

    export_measurements(source, dest)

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
    elif not complete:
        dest.execute("""
            DELETE FROM titles
            WHERE appid NOT IN (SELECT appid FROM pools)
              AND appid NOT IN (SELECT appid FROM measurements)
              AND appid NOT IN (SELECT appid FROM profile_matches)
        """)
    if mode == "private" and source.execute("SELECT 1 FROM sqlite_schema WHERE name='requirement_text'").fetchone():
        dest.execute("""CREATE TABLE publisher_minimum (
            appid INTEGER PRIMARY KEY REFERENCES titles(appid),
            original_text TEXT NOT NULL, display_text TEXT NOT NULL, unresolved_fields TEXT NOT NULL
        )""")
        previous = source.row_factory
        source.row_factory = None
        rows = source.execute("""
            SELECT t.appid, t.original_text, t.display_text, t.unresolved_fields
            FROM requirement_text t
            JOIN requirements r USING (appid, platform, tier, source_id)
            JOIN games g USING (appid)
            WHERE t.platform='windows' AND t.tier='minimum' AND g.windows=1 AND g.name <> ''
        """)
        identifiers = {row[0] for row in dest.execute("SELECT appid FROM titles")}
        dest.executemany("INSERT INTO publisher_minimum VALUES (?, ?, ?, ?)", (row for row in rows if row[0] in identifiers))
        source.row_factory = previous
    if mode == "private" and CLASSIFICATIONS_FILE.exists():
        dest.execute("""CREATE TABLE catalogue_classifications (
            appid INTEGER PRIMARY KEY REFERENCES titles(appid),
            classification TEXT NOT NULL,
            steam_type TEXT,
            parent_appid INTEGER,
            exclude_from_recommendations INTEGER NOT NULL CHECK (exclude_from_recommendations IN (0, 1)),
            source_type TEXT NOT NULL,
            source_url TEXT NOT NULL,
            retrieved_at TEXT NOT NULL,
            evidence_note TEXT NOT NULL
        )""")
        payload = json.loads(CLASSIFICATIONS_FILE.read_text(encoding="utf-8"))
        identifiers = {row[0] for row in dest.execute("SELECT appid FROM titles")}
        dest.executemany(
            "INSERT INTO catalogue_classifications VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                (
                    entry["appid"], entry["classification"], entry.get("steam_type"),
                    entry.get("parent_appid"), int(bool(entry.get("exclude_from_recommendations"))),
                    entry["source_type"], entry["source_url"], entry["retrieved_at"], entry["evidence_note"],
                )
                for entry in payload.get("entries", [])
                if entry["appid"] in identifiers
            ),
        )
    if mode == "private" and source.execute("SELECT 1 FROM sqlite_schema WHERE name='external_provenance'").fetchone():
        dest.execute("""CREATE TABLE external_provenance (
            appid INTEGER NOT NULL REFERENCES titles(appid),
            platform TEXT NOT NULL,
            tier TEXT NOT NULL,
            edition TEXT NOT NULL,
            evidence_category TEXT NOT NULL,
            source_id TEXT NOT NULL,
            source_name TEXT NOT NULL,
            source_url TEXT NOT NULL,
            retrieved_at TEXT NOT NULL,
            confidence TEXT NOT NULL,
            apply_mode TEXT NOT NULL,
            reason TEXT NOT NULL,
            PRIMARY KEY (appid, platform, tier)
        )""")
        identifiers = {row[0] for row in dest.execute("SELECT appid FROM titles")}
        prov_rows = source.execute("SELECT * FROM external_provenance")
        dest.executemany(
            "INSERT INTO external_provenance VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (row for row in prov_rows if row[0] in identifiers),
        )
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
    parser.add_argument("--approval", type=Path, help="Release record for the exact approved inputs.")
    parser.add_argument("--expand-profiles", action="store_true", help="Evaluate the catalogue for supported integrated profiles using Node.js.")
    parser.add_argument("--complete", action="store_true", help="Group all Windows titles for complete catalogue search.")
    parser.add_argument("--requirements-db", type=Path, help="Use a privately rebuilt requirements snapshot.")
    parser.add_argument("--compatibility-catalogue", type=Path,
                        help="Use approved normalized Windows requirements and CPU release-era buckets from a serving catalogue.")
    args = parser.parse_args()
    if args.requirements_db and (args.approval or args.d1_sql):
        parser.error("Rebuilt requirements can only be exported for private evaluation.")
    if args.compatibility_catalogue and not args.approval:
        parser.error("Public compatibility inputs require a matching release record.")
    snapshot = args.snapshot or Path("dist") / json.loads(Path("dist/current.json").read_text())["snapshot_id"]
    if args.output.exists() or (args.d1_sql and args.d1_sql.exists()):
        parser.error("Output paths must be new files.")
    if args.d1_sql and args.d1_sql.resolve() == args.output.resolve():
        parser.error("SQLite and D1 SQL need different output paths.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_name(f".{args.output.name}.{uuid4().hex}")
    steam = args.requirements_db or snapshot / "steam.sqlite"
    with closing(sqlite3.connect(steam.resolve().as_uri() + "?mode=ro", uri=True)) as source:
        revision, verified = source.execute("SELECT id, steam_redistribution_verified FROM snapshot").fetchone()
        if revision != snapshot.name:
            parser.error("The requirements database and snapshot IDs differ.")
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
            compatibility_hash = None
            if args.compatibility_catalogue:
                source.execute("ATTACH DATABASE ? AS compatibility",
                               (args.compatibility_catalogue.resolve().as_uri() + "?mode=ro",))
                if source.execute("SELECT revision FROM compatibility.catalogue").fetchone() != (revision,):
                    parser.error("Compatibility catalogue and snapshot revisions do not match.")
                compatibility_hash = compatibility_sha256(source)
            if approval.get("compatibility_sha256") != compatibility_hash:
                parser.error("The release record does not match the normalized compatibility inputs.")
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
                mode = "cleared" if verified and not args.requirements_db and not has_game_metadata(source) else "private"
                complete = args.complete or bool(args.requirements_db or args.compatibility_catalogue)
                build(source, dest, revision, mode, temporary if args.expand_profiles and not complete else None,
                      complete, compatibility=bool(args.compatibility_catalogue))
                if args.d1_sql:
                    with args.d1_sql.open("x", encoding="utf-8") as output:
                        write_d1(dest, output)
            temporary.replace(args.output)
        finally:
            temporary.unlink(missing_ok=True)
    print(args.output)


if __name__ == "__main__":
    main()
