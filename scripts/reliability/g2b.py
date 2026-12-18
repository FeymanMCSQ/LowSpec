"""Paired exposed development replay. Raw G2a inputs stay local."""
import argparse
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import subprocess
from tempfile import TemporaryDirectory

from steam_pipeline.normalize import analyse
from steam_pipeline.reconcile import resolve, PRIORITY
from web.export_catalogue import export_measurements, SCHEMA
from .frozen import G0, original
from .g2a_private import readonly, SNAPSHOT
from .hardware import text_sha


PRIOR = "0a56a9681db0a5fc8242b86727b11c8002af8403"
OUT = Path("docs/reliability/g2b")


def digest(value):
    return sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def restricted(source):
    ids = {m["appid"] for m in json.loads(Path("validation/low-end.json").read_text("utf8"))["measurements"]}
    for name in ("C001", "C002"):
        case = json.loads(Path(f"docs/reliability/g1b/{name}.json").read_text("utf8"))
        ids.update(r["appid"] for r in case.get("games", case.get("candidates")))
    assert len(ids) == 14
    assert source.execute("SELECT * FROM snapshot").fetchone() == (SNAPSHOT, 0)
    overlay = {}
    for appid in sorted(ids):
        rows = [(s, *analyse(t)) for s, t in source.execute("""
            SELECT source_id,display_text FROM requirement_text
            WHERE appid=? AND platform='windows' AND tier='minimum'""", (appid,))]
        rows.sort(key=lambda row: PRIORITY[row[0].replace("-", "_")])
        winner = resolve(rows)[0]
        assert winner == "steam-full-market"
        record = next(p for s, p, _ in rows if s == winner)
        fields = ("cpu", "gpu", "ram_mib", "gpu_vram_condition", "extra_hardware_conditions")
        overlay[appid] = dict(source_id=winner, **{
            k: json.dumps(record[k]) if k in ("cpu", "gpu") and record[k] else record[k] for k in fields})
    with closing(sqlite3.connect(":memory:")) as db:
        db.executescript(SCHEMA.read_text("utf8"))
        db.executemany("INSERT INTO titles(appid,name,genres) VALUES (?,'fixture','[]')",
                       source.execute("SELECT DISTINCT appid FROM gaming_observations"))
        export_measurements(source, db)
        groups = [json.loads(row[0])["runs"] for row in db.execute(
            "SELECT observation FROM measurements ORDER BY appid,cpu,gpu,ram_mib")]
        return overlay, dict(parsedSHA256=digest(overlay), runsSHA256=digest(groups),
                             retained=[len(g) for g in groups],
                             atLeast30=[sum(r["average_fps"] >= 30 for r in g) for g in groups])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--requirements", type=Path, help="Restricted frozen requirements DB")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    overlay = {}
    report = dict(g0=G0, prior=PRIOR, snapshot=SNAPSHOT, split="exposed development",
                  sha256LF={p: text_sha(Path(p)) for p in ["validation/low-end.json", "scripts/reliability/cases.json",
                            "docs/reliability/g1b/C001.json", "docs/reliability/g1b/C002.json"]})
    if args.requirements:
        with closing(sqlite3.connect(readonly(args.requirements), uri=True)) as source:
            overlay, report["restricted"] = restricted(source)
    with TemporaryDirectory() as temp:
        for name, commit in [("g0", G0), ("prior", PRIOR)]:
            original(commit, Path(temp) / name)
        host = "prototype/public/host-graphics.mjs"
        target = Path(temp) / "prior" / host
        target.parent.mkdir(exist_ok=True)
        target.write_bytes(subprocess.check_output(["git", "show", f"{PRIOR}:{host}"]))
        result = subprocess.check_output(["node", "--experimental-sqlite", "scripts/reliability/g2b.mjs", temp],
                                         input=json.dumps(overlay).encode())
        report.update(json.loads(result))
    path = OUT / ("fixed.json" if overlay else "approved.json")
    if args.write:
        path.parent.mkdir(exist_ok=True)
        with path.open("x", encoding="utf8") as out:
            json.dump(report, out, indent=2)
            out.write("\n")
    else:
        assert report == json.loads(path.read_text("utf8"))
    print(path, "written" if args.write else "verified")


if __name__ == "__main__":
    main()
