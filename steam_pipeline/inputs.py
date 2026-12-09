"""Pinned source acquisition and decoding, using the standard library."""

import csv
import hashlib
import io
import json
import re
from contextlib import contextmanager
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import Request, urlopen
from zipfile import ZipFile

csv.field_size_limit(32 * 1024 * 1024)
HARDWARE_ADAPTERS = {"blender_runs", "open_gpu_runs"}
ADAPTERS = {"fronkon", "steam_full_market", "nik_davis", "pc_game_benchmarks"} | HARDWARE_ADAPTERS


def read_lock(path):
    lock = json.loads(path.read_text())
    sources = lock["sources"]
    if lock["version"] != 1 or sum(source["adapter"] == "fronkon" for source in sources) != 1:
        raise ValueError("A version 1 lock with one FronkonGames catalogue is required")
    ids = {source["id"] for source in sources}
    names = {source["file"] for source in sources}
    if len(ids) != len(sources) or len(names) != len(sources):
        raise ValueError("Source IDs and filenames must be unique")
    for source in sources:
        if (source["adapter"] not in ADAPTERS
                or not re.fullmatch(r"[a-z0-9][a-z0-9.-]*", source["file"])
                or not re.fullmatch(r"[0-9a-f]{64}", source["sha256"])
                or source["bytes"] <= 0
                or not source["url"].startswith("https://")
                or source["upstream_rights"] not in {"verified", "unverified"}):
            raise ValueError(f"Invalid source entry: {source['id']}")
    return lock


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def verified(path, source):
    return (path.is_file() and path.stat().st_size == source["bytes"]
            and sha256(path) == source["sha256"])


def obtain(directory, source, *, download=False):
    # Keep pinned revisions side by side. Also accept an already downloaded file.
    pinned = directory / source["sha256"] / source["file"]
    for path in (pinned, directory / source["file"]):
        if verified(path, source):
            return path
    if not download:
        raise ValueError(f"Missing or invalid {source['file']}. Run fetch for the pinned revision.")
    pinned.parent.mkdir(parents=True, exist_ok=True)
    request = Request(source["url"], headers={"User-Agent": "steam-recommendation-data/1.0"})
    with NamedTemporaryFile(dir=pinned.parent, delete=False) as temporary:
        path = Path(temporary.name)
    try:
        with urlopen(request, timeout=120) as response, path.open("wb") as output:
            if not response.geturl().startswith("https://"):
                raise ValueError(f"Insecure redirect for {source['id']}")
            # A bounded copy prevents a changed upstream from consuming arbitrary disk space.
            remaining = source["bytes"]
            while remaining > 0 and (chunk := response.read(min(1024 * 1024, remaining))):
                output.write(chunk)
                remaining -= len(chunk)
            if response.read(1):
                raise ValueError(f"{source['file']} exceeds its pinned length")
        if not verified(path, source):
            raise ValueError(f"Source checksum or length mismatch for {source['file']}")
        path.replace(pinned)
        return pinned
    finally:
        path.unlink(missing_ok=True)


@contextmanager
def csv_rows(path, required, member=None):
    if member:
        with ZipFile(path) as archive, archive.open(member) as raw:
            with io.TextIOWrapper(raw, encoding="utf-8-sig", newline="") as stream:
                yield read_csv(stream, required)
    else:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            yield read_csv(stream, required)


def read_csv(stream, required):
    reader = csv.DictReader(stream, strict=True)
    if not set(required).issubset(reader.fieldnames or []):
        raise ValueError(f"CSV schema changed. Missing columns: {set(required) - set(reader.fieldnames or [])}")
    return reader
