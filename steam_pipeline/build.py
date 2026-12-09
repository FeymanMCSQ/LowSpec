"""Build a reproducible SQLite snapshot and a Cloudflare D1 import."""

import hashlib
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory

from .gaming import ingest_gaming
from .ingest import ingest_benchmarks, ingest_catalogue, ingest_requirements
from .inputs import HARDWARE_ADAPTERS, obtain, sha256
from .normalize import RULES_PATH

HERE = Path(__file__).resolve().parent
SCHEMA = HERE / "schema.sql"
INDEXES = HERE / "indexes.sql"
REQUIREMENT_TEXT_SCHEMA = HERE / "requirement-text.sql"
TABLES = ("snapshot", "sources", "games", "preferences", "requirements", "benchmarks", "gaming_observations")
D1_FREE_DATABASE_BYTES = 500_000_000
SQL_STATEMENT_BYTES = 80_000


def json_text(data):
    return json.dumps(data, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def snapshot_id(lock):
    digest = hashlib.sha256(json_text(lock).encode())
    for path in sorted([*HERE.glob("*.py"), SCHEMA, INDEXES, REQUIREMENT_TEXT_SCHEMA, RULES_PATH]):
        digest.update(path.name.encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()[:24]


def sql_value(value):
    if value is None:
        return "NULL"
    if isinstance(value, str):
        if "\0" in value:
            return "CAST(X'" + value.encode().hex() + "' AS TEXT)"
        return "'" + value.replace("'", "''") + "'"
    return repr(value)


def export_d1(db, path):
    with path.open("w", encoding="utf-8", newline="\n") as output:
        output.write(SCHEMA.read_text())
        for table in TABLES:
            prefix = f"INSERT INTO {table} VALUES\n"
            rows = []
            size = len(prefix) + 2
            order = ",".join(str(i + 1) for i, _ in enumerate(db.execute(f"PRAGMA table_info({table})")))
            for row in db.execute(f"SELECT * FROM {table} ORDER BY {order}"):
                values = "(" + ",".join(map(sql_value, row)) + ")"
                width = len(values.encode("utf-8")) + 2
                if width + len(prefix) + 2 > SQL_STATEMENT_BYTES:
                    raise ValueError(f"A {table} row exceeds the D1 statement budget")
                if rows and size + width > SQL_STATEMENT_BYTES:
                    output.write(prefix + ",\n".join(rows) + ";\n")
                    rows, size = [], len(prefix) + 2
                rows.append(values)
                size += width
            if rows:
                output.write(prefix + ",\n".join(rows) + ";\n")
        output.write(INDEXES.read_text())


def coverage(db, catalogue_stats, requirements, benchmarks):
    counts = {
        "catalogue": catalogue_stats,
        "requirements_by_source": requirements,
        "benchmarks": benchmarks,
        "catalogue_platform_support": dict(zip(("windows", "mac", "linux"), db.execute(
            "SELECT SUM(windows = 1), SUM(mac = 1), SUM(linux = 1) FROM games"
        ).fetchone())),
        "appids_with_preferences": db.execute("SELECT COUNT(DISTINCT appid) FROM preferences").fetchone()[0],
        "platform_and_tier": {},
    }
    for platform, tier, raw, cpu, gpu, ram, named, structured, comparable_cpu, comparable_gpu, both in db.execute(
        """WITH evidence AS (
            SELECT r.*,
              EXISTS (SELECT 1 FROM json_each(cpu_options) j
                      WHERE j.type = 'text' OR json_extract(j.value, '$.model') IS NOT NULL) AS cpu_named,
              EXISTS (SELECT 1 FROM json_each(gpu_options) j
                      WHERE j.type = 'text' OR json_extract(j.value, '$.model') IS NOT NULL) AS gpu_named,
              EXISTS (SELECT 1 FROM json_each(cpu_options) j
                      WHERE j.type = 'text' OR json_extract(j.value,'$.model') IS NOT NULL
                        OR json_extract(j.value,'$.cores','$.threads','$.base_mhz','$.clock_mhz')
                           != '[null,null,null,null]') AS cpu_structured,
              EXISTS (SELECT 1 FROM json_each(gpu_options))
                OR (COALESCE(json_extract(gpu,'$.unparsed_alternative'),0) = 0
                    AND (json_extract(gpu,'$.feature_level') IS NOT NULL
                         OR json_extract(gpu,'$.vram_mib') IS NOT NULL)) AS gpu_structured,
              EXISTS (SELECT 1 FROM json_each(cpu_options) j JOIN benchmarks b
                      ON b.kind = 'cpu' AND b.model = CASE j.type WHEN 'text' THEN j.value
                         ELSE json_extract(j.value,'$.model') END) AS cpu_benchmarked,
              EXISTS (SELECT 1 FROM json_each(gpu_options) j JOIN benchmarks b
                      ON b.kind = 'gpu' AND b.model = CASE j.type WHEN 'text' THEN j.value
                         ELSE json_extract(j.value,'$.model') END) AS gpu_benchmarked
            FROM (
                SELECT *,
                  CASE json_type(cpu) WHEN 'array' THEN cpu ELSE json_extract(cpu,'$.options') END AS cpu_options,
                  CASE json_type(gpu) WHEN 'array' THEN gpu ELSE json_extract(gpu,'$.options') END AS gpu_options
                FROM requirements
            ) r
        )
        SELECT platform, tier, COUNT(*), SUM(cpu_named), SUM(gpu_named), COUNT(ram_mib),
               SUM(cpu_named AND gpu_named AND ram_mib IS NOT NULL
                   AND NOT gpu_vram_condition AND NOT extra_hardware_conditions),
               SUM(cpu_structured AND gpu_structured AND ram_mib IS NOT NULL
                   AND NOT gpu_vram_condition AND NOT extra_hardware_conditions
                   AND COALESCE(json_extract(gpu,'$.unparsed_feature_level'),0) = 0),
               SUM(cpu_benchmarked), SUM(gpu_benchmarked),
               SUM(cpu_benchmarked AND gpu_benchmarked AND ram_mib IS NOT NULL
                   AND NOT gpu_vram_condition AND NOT extra_hardware_conditions)
        FROM evidence GROUP BY platform, tier ORDER BY platform, tier"""
    ):
        counts["platform_and_tier"][f"{platform}_{tier}"] = {
            "requirement_records": raw, "cpu_model": cpu, "gpu_model": gpu, "ram_mib": ram,
            "all_three_without_extra_conditions": named, "all_three_structured": structured,
            "cpu_with_rendering_reference": comparable_cpu, "gpu_with_rendering_reference": comparable_gpu,
            "all_three_with_cpu_and_gpu_rendering_references": both,
        }
    return counts


def create_database(directory, key, lock, paths):
    database_path = directory / "steam.sqlite"
    with closing(sqlite3.connect(database_path)) as db:
        db.execute("PRAGMA foreign_keys = ON")
        db.executescript(SCHEMA.read_text())
        db.executescript(REQUIREMENT_TEXT_SCHEMA.read_text(encoding="utf-8"))
        sources = lock["sources"]
        steam = [source for source in sources if source["adapter"] not in HARDWARE_ADAPTERS]
        redistributable = all(source["upstream_rights"] == "verified" for source in steam)
        db.execute("INSERT INTO snapshot VALUES (?, ?)", (key, redistributable))
        db.executemany("INSERT INTO sources VALUES (?, ?, ?, ?, ?, ?)", (
            tuple(source[field] for field in ("id", "revision", "sha256", "url", "license", "upstream_rights"))
            for source in sources
        ))
        catalogue_source = next(source for source in steam if source["adapter"] == "fronkon")
        catalogue, catalogue_stats = ingest_catalogue(db, catalogue_source, paths[catalogue_source["id"]])
        if not catalogue:
            raise ValueError("Catalogue is empty")
        requirements = ingest_requirements(db, [source for source in steam if source != catalogue_source],
                                          paths, catalogue)
        benchmarks = ingest_benchmarks(db, [s for s in sources if s["adapter"] == "blender_runs"], paths)
        gaming = ingest_gaming(db, [s for s in sources if s["adapter"] == "open_gpu_runs"], paths)
        db.executescript(INDEXES.read_text())
        if db.execute("PRAGMA foreign_key_check").fetchone() or db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
            raise ValueError("Generated database failed integrity checks")
        report = coverage(db, catalogue_stats, requirements, benchmarks)
        report["gaming_observations"] = gaming
        export_d1(db, directory / "d1.sql")

    size = database_path.stat().st_size
    if size > D1_FREE_DATABASE_BYTES:
        raise ValueError(f"SQLite snapshot exceeds the D1 Free per-database limit: {size} bytes")
    report.update({
        "snapshot_id": key,
        "steam_redistribution_verified": redistributable,
        "sqlite_bytes": size,
        "d1_sql_bytes": (directory / "d1.sql").stat().st_size,
    })
    (directory / "coverage.json").write_text(json_text(report), encoding="utf-8")
    (directory / "sources.lock.json").write_text(json_text(lock), encoding="utf-8")
    checksums = {name: sha256(directory / name) for name in (
        "steam.sqlite", "d1.sql", "coverage.json", "sources.lock.json"
    )}
    (directory / "checksums.json").write_text(json_text(checksums), encoding="utf-8")


def verify_snapshot(directory):
    checksums = json.loads((directory / "checksums.json").read_text())
    expected = {"steam.sqlite", "d1.sql", "coverage.json", "sources.lock.json"}
    if set(checksums) != expected or any(sha256(directory / name) != value for name, value in checksums.items()):
        raise ValueError(f"Snapshot integrity check failed: {directory}")


def build(lock, raw_directory, output, *, fetch=False):
    paths = {source["id"]: obtain(raw_directory, source, download=fetch) for source in lock["sources"]}
    key = snapshot_id(lock)
    output.mkdir(parents=True, exist_ok=True)
    destination = output / key
    if not destination.exists():
        with TemporaryDirectory(dir=output, prefix=".build-") as staging:
            staged = Path(staging) / key
            staged.mkdir()
            create_database(staged, key, lock, paths)
            try:
                staged.rename(destination)
            except OSError:
                if not destination.is_dir():
                    raise
    verify_snapshot(destination)

    with NamedTemporaryFile(dir=output, mode="w", encoding="utf-8", delete=False) as pointer:
        pointer.write(json_text({"snapshot_id": key}))
    path = Path(pointer.name)
    try:
        os.replace(path, output / "current.json")
    finally:
        path.unlink(missing_ok=True)
    return destination
