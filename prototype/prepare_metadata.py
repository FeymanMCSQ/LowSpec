"""Add a local discovery index to an existing verified Steam snapshot."""

import argparse
import json
import sqlite3
from contextlib import closing
from decimal import Decimal, InvalidOperation
from pathlib import Path
from tempfile import TemporaryDirectory

from steam_pipeline.build import verify_snapshot
from steam_pipeline.ingest import appid
from steam_pipeline.inputs import csv_rows, obtain, read_lock

SCHEMA = Path(__file__).with_name("discovery-schema.sql")
CATALOGUE_FIELDS = ("AppID", "Genres", "Initial price", "Price", "Positive", "Negative")


def paid_cents(row):
    for field in ("Initial price", "Price"):
        try:
            value = Decimal(row[field])
        except (InvalidOperation, TypeError):
            continue
        cents = value * 100
        if value.is_finite() and 0 < value <= 100_000 and cents == cents.to_integral_value():
            return int(cents)
    return None


def count(value):
    return int(value) if value and value.isascii() and value.isdigit() and len(value) < 10 else 0


def explicit_free(path, catalog):
    with csv_rows(path, ("appid", "is_free")) as rows:
        return {key for row in rows
                if row["is_free"].lower() == "true" and (key := appid(row["appid"])) in catalog}


def prepare(snapshot, raw, output):
    verify_snapshot(snapshot)
    lock = read_lock(snapshot / "sources.lock.json")
    with closing(sqlite3.connect(f"{(snapshot / 'steam.sqlite').resolve().as_uri()}?mode=ro", uri=True)) as existing:
        key = existing.execute("SELECT id FROM snapshot").fetchone()[0]
        catalogue = {game for game, in existing.execute("SELECT appid FROM games")}
    source = next(entry for entry in lock["sources"] if entry["adapter"] == "fronkon")
    prices_path = obtain(raw, source)
    full_market = next((entry for entry in lock["sources"] if entry["adapter"] == "steam_full_market"), None)
    free = explicit_free(obtain(raw, full_market), catalogue) if full_market else set()
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent, prefix=".discovery-") as temp:
        staged = Path(temp) / "metadata.sqlite"
        with closing(sqlite3.connect(staged)) as db:
            db.executescript(SCHEMA.read_text())
            db.execute("INSERT INTO discovery_snapshot VALUES (?)", (key,))
            seen = set()
            with csv_rows(prices_path, CATALOGUE_FIELDS) as rows:
                for row in rows:
                    identifier = appid(row["AppID"])
                    if identifier not in catalogue:
                        continue
                    seen.add(identifier)
                    genres = sorted({label.strip() for label in row["Genres"].split(",") if label.strip()},
                                    key=str.casefold)
                    price = paid_cents(row)
                    if price is None and (identifier in free or any(label.lower() == "free to play" for label in genres)):
                        price = 0
                    positive, negative = (count(row[key]) for key in ("Positive", "Negative"))
                    review_count = positive + negative
                    rank = (positive + 30) / (review_count + 50)
                    db.execute("INSERT INTO discovery_details VALUES (?, ?, ?, ?, ?)",
                               (identifier, price, json.dumps(genres, ensure_ascii=False), review_count, rank))
                    db.executemany("INSERT OR IGNORE INTO discovery_genres VALUES (?, ?)",
                                   ((genre, identifier) for genre in genres))
            if seen != catalogue or db.execute("PRAGMA quick_check").fetchone() != ("ok",):
                raise ValueError("Discovery index does not match the source snapshot")
            db.commit()
        staged.replace(output)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--snapshot", type=Path)
    args.add_argument("--raw", type=Path, default=Path("data/raw"))
    args.add_argument("--output", type=Path)
    options = args.parse_args()
    snapshot = options.snapshot or Path("dist") / json.loads(Path("dist/current.json").read_text())["snapshot_id"]
    output = options.output or Path("data/discovery") / f"{snapshot.name}.sqlite"
    prepare(snapshot, options.raw, output)
    print(output)


if __name__ == "__main__":
    main()
