"""Replay the pinned, restricted requirements. Only aggregates may leave the workspace."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from decimal import Decimal, ROUND_CEILING
from hashlib import sha256
from itertools import groupby
import json
from pathlib import Path
import re
import sqlite3
import subprocess
from tempfile import TemporaryDirectory

from steam_pipeline.inputs import read_lock, obtain
from steam_pipeline.normalize import requirement_fields
from steam_pipeline.reconcile import FIELDS
from web.export_catalogue import compatibility_sha256

from .frozen import G0, original
from .g2a import G1B, record, verify
from .hardware import ROOT, text_sha

SNAPSHOT = "921589ebd591759d3b42c295"
RELEASE = ROOT / "web/releases"
INDEX = ROOT / "dist" / SNAPSHOT / "sources.lock.json"


def readonly(file):
    if not file.is_file():
        raise ValueError(file.name)
    return file.resolve().as_uri() + "?mode=ro"


def era(date):
    year = re.search(r"\b(?:19|20)\d\d\b", date or "")
    if not year:
        return "unknown"
    return "through2011" if year[0] <= "2011" else "2012-19" if year[0] <= "2019" else "2020+"


def branch(value):
    if isinstance(value, list):
        return len(value)
    return len(value.get("options", [])) if value else 0


def sources(db, years):
    totals = defaultdict(Counter)
    pairs = defaultdict(Counter)
    adds = Counter()
    corpus = Counter()
    records = db.execute("""
        SELECT a.appid,a.platform,a.tier,r.primary_source,r.reason,a.source_id,a.parsed,t.display_text
        FROM requirement_resolution r
        JOIN requirement_analysis a USING(appid,platform,tier)
        JOIN requirement_text t USING(appid,platform,tier,source_id)
        ORDER BY a.appid,a.platform,a.tier,a.source_id
    """)
    for key, group in groupby(records, lambda row: row[:5]):
        appid, platform, tier, primary, reason = key
        rows = {s: (json.loads(p), requirement_fields(t)[0]) for *_, s, p, t in group}
        stats = totals[f"{platform}/{tier}"]
        stats[reason] += 1
        if platform == "windows" and tier == "minimum" and appid in years:
            corpus[reason] += 1
            new = {key for key in ("cpu", "gpu", "ram") if not rows[primary][1].get(key)
                   and any(fields.get(key) for _, fields in rows.values())}
            if new:
                adds.update(new)
                adds["any"] += 1
                adds["reason/" + reason] += 1
        base = rows[primary][0]
        for source, (other, _) in rows.items():
            if source == primary:
                continue
            for field in FIELDS:
                a, b = base[field], other[field]
                kind = ("bothAbsent" if a is None and b is None else "additional" if a is None
                        else "primaryOnly" if b is None else "same" if a == b else "disagree")
                dimension = "multiple" if field != "ram_mib" and max(branch(a), branch(b)) > 1 else "singleOrMissing"
                for bucket in (f"pair/{primary}/{source}/{platform}/{tier}", "era/" + years.get(appid, "unknown"),
                               f"branches/{dimension}"):
                    pairs[bucket + "/" + field][kind] += 1
    if adds["any"] != 391 or sum(corpus.values()) != 30275:
        raise ValueError("Different G0 complementary source population")
    return {"resolution": totals, "namedWindowsMinimum": corpus, "g0AdditionalLabels": adds,
            "normalizedPairs": pairs}


def compare(db, years):
    strata = defaultdict(Counter)
    changes = defaultdict(list)
    losses = defaultdict(Counter)
    columns = ["cpu", "gpu", "ram_mib", "gpu_vram_condition", "extra_hardware_conditions"]
    records = db.execute("""
        SELECT b.appid,b.source_id,c.source_id,b.cpu,b.gpu,b.ram_mib,b.gpu_vram_condition,b.extra_hardware_conditions,
               c.cpu,c.gpu,c.ram_mib,c.gpu_vram_condition,c.extra_hardware_conditions
        FROM approved.titles b JOIN candidate.titles c USING(appid) ORDER BY b.appid
    """)
    for appid, source, selected, *values in records:
        before, after = values[:5], values[5:]
        # A supplied but unresolved CPU prevents a missing-field fallback.
        # It contributes no extracted value to coverage.
        marker = after[0] == '{"options": [], "unparsed_alternative": true}'
        if marker:
            after[0] = None
        if bool(source) != bool(selected):
            raise ValueError("Lost or created a publisher row")
        row = Counter(titles=1, hasMinimum=int(bool(source)), changedSource=int(source != selected),
                      unresolvedCpuMarkers=int(marker),
                      allThreeBefore=int(all(before[:3])), allThreeAfter=int(all(after[:3])))
        for i, (left, right) in enumerate(zip(before, after)):
            col = columns[i]
            row[col + "Before"] = int(bool(left))
            row[col + "After"] = int(bool(right))
            if left != right:
                row[col + "Changed"] += 1
                change = "Gained" if not left else "Lost" if not right else "Revised"
                row[col + change] += 1
                changes[col + change].append(appid)
        if row["allThreeBefore"] != row["allThreeAfter"]:
            row["allThreeGained" if row["allThreeAfter"] else "allThreeLost"] += 1
        for k in ("total", "source/" + (source or "none"), "era/" + years[appid]):
            strata[k].update(row)
    if strata["total"]["titles"] != 154152 or strata["total"]["hasMinimum"] != 126572:
        raise ValueError("Unexpected catalogue intersection")
    for field in FIELDS:
        for appid in changes[field + "Lost"]:
            raw, = db.execute("""SELECT a.evidence FROM requirements r JOIN requirement_analysis a
                USING(appid,platform,tier,source_id) WHERE appid=? AND platform='windows' AND tier='minimum'""",
                              (appid,)).fetchone()
            evidence = json.loads(raw)
            labels = {force for key, _, _, force in evidence["spans"] if key == field.removesuffix("_mib")}
            losses[field]["+".join(sorted(labels)) or "noMatchingLabel"] += 1
    return {"coverage": strata, "lostFieldSourceTags": losses, "sha256SortedChangedIds": {
        name: sha256(json.dumps(ids, separators=(",", ":")).encode()).hexdigest() for name, ids in changes.items()}}


def audit(args):
    pinned = json.loads((RELEASE / (SNAPSHOT + "-compatibility.json")).read_bytes())
    inputs = {}
    for src in read_lock(INDEX)["sources"]:
        if src["adapter"] in {"steam_full_market", "nik_davis", "pc_game_benchmarks"}:
            obtain(ROOT / "data/raw", src)
            inputs[src["id"]] = {k: src[k] for k in ("sha256", "revision", "upstream_rights")}
    with closing(sqlite3.connect(readonly(args.requirements), uri=True)) as db:
        db.execute("ATTACH ? AS approved", (readonly(RELEASE / "catalogue.sqlite"),))
        db.execute("ATTACH ? AS candidate", (readonly(args.serving),))
        if (db.execute("SELECT * FROM snapshot").fetchone() != (SNAPSHOT, 0)
                or db.execute("SELECT revision,mode FROM candidate.catalogue").fetchone() != (SNAPSHOT, "private")):
            raise ValueError("Unexpected snapshot or permissions")
        old = compatibility_sha256(db, "approved")
        if old != pinned["compatibility_sha256"]:
            raise ValueError("Approved inputs changed")
        if db.execute("""SELECT count(*) FROM candidate.titles c JOIN requirements r USING(appid)
                WHERE r.platform='windows' AND r.tier='minimum' AND (c.source_id IS NOT r.source_id
                OR c.cpu IS NOT r.cpu OR c.gpu IS NOT r.gpu OR c.ram_mib IS NOT r.ram_mib
                OR c.gpu_vram_condition IS NOT r.gpu_vram_condition
                OR c.extra_hardware_conditions IS NOT r.extra_hardware_conditions)""").fetchone()[0]:
            raise ValueError("Private export differs from ingestion")
        years = {k: era(d) for k, d in db.execute("""SELECT appid,release_date FROM candidate.titles
                LEFT JOIN candidate.game_metadata USING(appid)""")}
        digest = sha256()
        source_counts = Counter()
        structured = defaultdict(Counter)
        for key, platform, tier, source, text, display, parsed, evidence in db.execute("""
            SELECT appid,platform,tier,source_id,original_text,display_text,parsed,evidence FROM requirement_text
            JOIN requirement_analysis USING(appid,platform,tier,source_id) ORDER BY 1,2,3,4"""):
            source_counts[f"{source}/{platform}/{tier}"] += 1
            digest.update(json.dumps([key, platform, tier, source, text, display, parsed, evidence]).encode() + b"\n")
            if source == "pc-game-benchmarks":
                ram = json.loads(text)[2]
                actual = json.loads(parsed)["ram_mib"]
                stats = structured[tier]
                if not ram or not re.fullmatch(r"\d+(?:\.\d+)?", ram) or not 0 < Decimal(ram) <= 1024:
                    stats["missingOrOutOfRange"] += 1
                    stats["unexpected"] += int(actual is not None)
                else:
                    expected = int((Decimal(ram) * 1024).to_integral_value(rounding=ROUND_CEILING))
                    stats["inRange"] += 1
                    stats["exact"] += int(actual == expected)
                    stats["missing"] += int(actual is None)
                    stats["different"] += int(actual is not None and actual != expected)
        if sum(source_counts.values()) != db.execute("SELECT count(*) FROM requirement_text").fetchone()[0]:
            raise ValueError("Unlinked private evidence")
        return {"snapshot": SNAPSHOT, "g0": G0, "prior": G1B, "sourceLockSha256LF": text_sha(INDEX),
                "inputs": inputs, "approvedCompatibility": old, "candidateCompatibility": compatibility_sha256(db, "candidate"),
                "privateEvidenceSha256": digest.hexdigest(), "sourceCounts": source_counts, "structuredRam": structured,
                **sources(db, years), **compare(db, years)}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("requirements", type=Path)
    cli.add_argument("serving", type=Path)
    cli.add_argument("legacy", type=Path)
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = cli.parse_args()
    verify()
    with TemporaryDirectory(dir=ROOT / ".dist") as path:
        original(G0, Path(path))
        panel = json.loads(subprocess.check_output(["node", "--experimental-sqlite", "scripts/reliability/g2a-panel.mjs",
                                                   path, args.serving, args.requirements, args.legacy]))
        record("panel", panel, args)
    record("catalogue", audit(args), args)


if __name__ == "__main__":
    main()
