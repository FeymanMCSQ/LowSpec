"""Build the public game's card and detail metadata from the approved snapshot."""

import argparse
import gzip
import hashlib
import json
import shutil
import sqlite3
from contextlib import ExitStack, closing
from itertools import count, islice
from pathlib import Path
from tempfile import TemporaryDirectory

from .export_catalogue import compatibility_sha256

BATCH_SIZE = 64


def database_uri(path):
    return path.resolve().as_uri() + "?mode=ro"


def verify_database(db):
    if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
        raise ValueError("The public metadata export failed its integrity check.")

def attach_approved_source(db, metadata, approval):
    revision = approval["snapshot_id"]
    if approval.get("redistribution") != "approved" or db.execute(
        "SELECT revision, mode FROM catalogue"
    ).fetchone() != (revision, "cleared"):
        raise ValueError("The public catalogue does not match the release record.")
    db.execute("ATTACH DATABASE ? AS compatibility", (database_uri(metadata),))
    if db.execute("SELECT revision FROM compatibility.catalogue").fetchone() != (revision,):
        raise ValueError("The media source and public catalogue revisions do not match.")
    for schema in ("main", "compatibility"):
        if compatibility_sha256(db, schema) != approval["compatibility_sha256"]:
            raise ValueError(f"The {schema} catalogue compatibility fields do not match the release record.")


def approved_rows(db):
    return db.execute("""
        SELECT m.appid, m.header_image, m.screenshots, m.description, m.positive,
               m.negative, m.release_date, m.developers, m.publishers, m.tags
        FROM compatibility.game_metadata m
        JOIN titles t USING (appid)
        ORDER BY m.appid
    """)


def hash_row(digest, row):
    digest.update((json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n").encode())


def verify_inputs(catalogue, metadata, approval):
    with closing(sqlite3.connect(database_uri(catalogue), uri=True)) as db:
        attach_approved_source(db, metadata, approval)
        digest = hashlib.sha256()
        for row in approved_rows(db):
            hash_row(digest, row)
        if digest.hexdigest() != approval["game_media_sha256"]:
            raise ValueError("The game metadata does not match the release record.")


def export(catalogue, metadata, approval, output):
    if output.exists():
        raise ValueError("Choose a new output directory.")
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent, prefix=".public-media-") as temporary:
        staged = Path(temporary) / "release"
        staged.mkdir()
        bundle = staged / "catalogue.sqlite"
        shutil.copyfile(catalogue, bundle)
        with ExitStack() as connections:
            db = connections.enter_context(closing(sqlite3.connect(bundle, uri=True)))
            attach_approved_source(db, metadata, approval)

            db.execute("""
                CREATE TABLE game_cards (
                    appid INTEGER PRIMARY KEY REFERENCES titles(appid),
                    header_image TEXT,
                    positive INTEGER,
                    negative INTEGER,
                    tags TEXT NOT NULL CHECK (json_valid(tags)),
                    detail_batch INTEGER NOT NULL
                )
            """)
            parts = []
            for shard in (0, 1):
                part = connections.enter_context(closing(sqlite3.connect(staged / f"game-details-{shard}.sqlite")))
                part.execute("PRAGMA page_size = 1024")
                part.execute("CREATE TABLE batches (id INTEGER PRIMARY KEY, payload BLOB NOT NULL)")
                parts.append(part)

            rows = approved_rows(db)
            digest = hashlib.sha256()
            for batch_id in count():
                batch = list(islice(rows, BATCH_SIZE))
                if not batch:
                    break
                cards = []
                details = {}
                for row in batch:
                    hash_row(digest, row)
                    appid, image, screenshots, description, positive, negative, released, developers, publishers, tags = row
                    cards.append((appid, image, positive, negative, tags, batch_id))
                    details[appid] = [json.loads(screenshots), description, released, developers, publishers]
                db.executemany("INSERT INTO game_cards VALUES (?, ?, ?, ?, ?, ?)", cards)
                payload = json.dumps(details, ensure_ascii=False, separators=(",", ":")).encode()
                parts[batch_id % len(parts)].execute("INSERT INTO batches VALUES (?, ?)", (
                    batch_id, gzip.compress(payload, compresslevel=6, mtime=0),
                ))

            if digest.hexdigest() != approval["game_media_sha256"]:
                raise ValueError("The game metadata does not match the release record.")
            if db.execute("SELECT count(*) FROM game_cards").fetchone() != db.execute("SELECT count(*) FROM titles").fetchone():
                raise ValueError("The approved media does not cover all public catalogue AppIDs.")
            for database in (db, *parts):
                database.commit()
                verify_database(database)

        for item in staged.iterdir():
            if item.stat().st_size >= 100 * 1024**2:
                raise ValueError(f"{item.name} exceeds the repository's per-file size limit.")
        staged.replace(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, nargs="?")
    parser.add_argument("--catalogue", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--approval", type=Path, required=True)
    parser.add_argument("--verify-inputs", action="store_true", help="Check the pinned compatibility and metadata inputs without writing an export.")
    args = parser.parse_args()
    approval = json.loads(args.approval.read_text(encoding="utf-8"))
    if args.verify_inputs:
        if args.output:
            parser.error("--verify-inputs takes no output path.")
        verify_inputs(args.catalogue, args.metadata, approval)
        print("Compatibility and game metadata match the public approval record.")
    else:
        if not args.output:
            parser.error("An output path is required to export.")
        export(args.catalogue, args.metadata, approval, args.output)
        print(args.output)


if __name__ == "__main__":
    main()
