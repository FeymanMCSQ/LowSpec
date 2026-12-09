"""Add a local discovery index to an existing verified Steam snapshot."""

import argparse
import json
import sqlite3
import re
from contextlib import closing
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from steam_pipeline.build import verify_snapshot
from steam_pipeline.ingest import appid
from steam_pipeline.inputs import csv_rows, obtain, read_lock

SCHEMA = Path(__file__).with_name("discovery-schema.sql")
GAME_SCHEMA = Path(__file__).with_name("game-metadata.sql")
CATALOGUE_FIELDS = ("AppID", "Genres", "Initial price", "Price", "Positive", "Negative")
GAME_FIELDS = ("Header image", "Screenshots", "About the game", "Release date", "Developers", "Publishers", "Tags")


def clean(value):
    if not value:
        return None
    return value.replace("\x00", "").strip() or None


def image_url(value):
    value = value.strip()
    try:
        url = urlsplit(value)
        if (url.scheme == "https" and url.hostname and url.hostname.endswith(".steamstatic.com")
                and url.netloc == url.hostname and not any(character.isspace() for character in value)):
            return value
    except ValueError:
        pass
    return None


class Description(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def handle_starttag(self, tag, attrs):
        if tag in {"br", "div", "p", "li", "ul", "ol", "h1", "h2", "h3"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        self.handle_starttag(tag, ())

    def text(self):
        return clean("\n\n".join(line.strip() for line in "".join(self.parts).splitlines() if line.strip()))


def insert_metadata(db, identifier, row):
    parser = Description()
    parser.feed(row["About the game"] or "")
    parser.close()
    screenshots = list(dict.fromkeys(url for value in (row["Screenshots"] or "").split(",")
                                     if (url := image_url(value))))
    tags = list(dict.fromkeys(tag for value in (row["Tags"] or "").split(",") if (tag := clean(value))))
    reviews = [int(value) if value and re.fullmatch(r"[0-9]{1,9}", value) else None
               for value in (row["Positive"], row["Negative"])]
    db.execute("INSERT INTO game_metadata VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", (
        identifier, image_url(row["Header image"] or ""), json.dumps(screenshots), parser.text(), *reviews,
        clean(row["Release date"]), clean(row["Developers"]), clean(row["Publishers"]),
        json.dumps(tags, ensure_ascii=False),
    ))


def metadata_source(snapshot, raw):
    lock = read_lock(snapshot / "sources.lock.json")
    return obtain(raw, next(entry for entry in lock["sources"] if entry["adapter"] == "fronkon"))


def enrich(snapshot, raw, base, output):
    if output.exists() or base.resolve() == output.resolve():
        raise ValueError("Choose a new private output path.")
    prices_path = metadata_source(snapshot, raw)
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent, prefix=".discovery-") as temp:
        staged = Path(temp) / "metadata.sqlite"
        with closing(sqlite3.connect(base.resolve().as_uri() + "?mode=ro", uri=True)) as original, closing(
            sqlite3.connect(staged)
        ) as db:
            if original.execute("SELECT snapshot_id FROM discovery_snapshot").fetchone() != (snapshot.name,):
                raise ValueError("Discovery index and metadata source revisions do not match.")
            original.backup(db)
            db.executescript(GAME_SCHEMA.read_text())
            db.execute("DELETE FROM game_metadata")
            pending = {identifier for identifier, in db.execute("SELECT appid FROM discovery_details")}
            with csv_rows(prices_path, ("AppID", "Positive", "Negative", *GAME_FIELDS)) as rows:
                for row in rows:
                    identifier = appid(row["AppID"])
                    if identifier in pending:
                        insert_metadata(db, identifier, row)
                        pending.remove(identifier)
            if pending or db.execute("PRAGMA quick_check").fetchone() != ("ok",):
                raise ValueError("Game metadata does not match the discovery index")
            db.commit()
        staged.replace(output)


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


def prepare(snapshot, raw, output, with_game_metadata=False):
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
            if with_game_metadata:
                db.executescript(GAME_SCHEMA.read_text())
            db.execute("INSERT INTO discovery_snapshot VALUES (?)", (key,))
            seen = set()
            fields = (*CATALOGUE_FIELDS, *GAME_FIELDS) if with_game_metadata else CATALOGUE_FIELDS
            with csv_rows(prices_path, fields) as rows:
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
                    if with_game_metadata:
                        insert_metadata(db, identifier, row)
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
    mode = args.add_mutually_exclusive_group()
    mode.add_argument("--enrich", type=Path, metavar="BASE_INDEX", help="Copy an existing index and enrich it for private use.")
    mode.add_argument("--with-game-metadata", action="store_true", help="Build a fresh private index with game metadata.")
    options = args.parse_args()
    snapshot = options.snapshot or Path("dist") / json.loads(Path("dist/current.json").read_text())["snapshot_id"]
    private = options.enrich or options.with_game_metadata
    default = (Path(".dist") / f"{snapshot.name}-private-metadata.sqlite" if private
               else Path("data/discovery") / f"{snapshot.name}.sqlite")
    output = options.output or default
    if private and output.exists():
        args.error("Choose a new private output path.")
    if options.enrich:
        enrich(snapshot, options.raw, options.enrich, output)
    else:
        prepare(snapshot, options.raw, output, options.with_game_metadata)
    print(output)


if __name__ == "__main__":
    main()
