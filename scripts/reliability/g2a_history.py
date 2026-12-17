"""Distinguish the approved projection from a fresh run of the G0 parser."""

import argparse
from collections import Counter
from contextlib import closing
from io import BytesIO
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from .g2a import G0, git, record, verify
from .g2a_private import RELEASE, SNAPSHOT, readonly
from web.export_catalogue import compatibility_sha256

# Run in a separate interpreter in the archived G0 source directory.
CHECK = """
import json, sqlite3, sys
from steam_pipeline.normalize import parse_requirements

db = sqlite3.connect(sys.argv[1], uri=True)
count = 0
for text, *row in db.execute('''
    SELECT display_text, cpu, gpu, ram_mib, gpu_vram_condition, extra_hardware_conditions
    FROM requirements JOIN requirement_text USING(appid,platform,tier,source_id)
    WHERE platform='windows' AND tier='minimum'
'''):
    p = parse_requirements(text)
    fields = [json.dumps(p[k]) if p[k] else None for k in ('cpu','gpu')]
    fields.extend([p['ram_mib'], int(p['gpu_vram_condition']), int(p['extra_hardware_conditions'])])
    if row != fields:
        raise ValueError('G0 parser differs from legacy projection')
    count += 1
print(count)
"""


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("legacy", type=Path)
    cli.add_argument("candidate", type=Path)
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = cli.parse_args()
    verify()
    files = ["steam_pipeline/" + f for f in ("__init__.py", "normalize.py", "constraints.py")]
    files.append("runtime/hardware-rules.json")
    archive = git("archive", "--format=zip", G0, *files)
    with TemporaryDirectory() as directory, ZipFile(BytesIO(archive)) as source:
        source.extractall(directory, files)
        count = int(subprocess.check_output([sys.executable, "-X", "utf8", "-c", CHECK,
                                            readonly(args.legacy)], cwd=directory))
    if count != 126586:
        raise ValueError("Unexpected historical population")
    with closing(sqlite3.connect(readonly(RELEASE / "catalogue.sqlite"), uri=True)) as db:
        db.execute("ATTACH ? AS legacy", (readonly(args.legacy),))
        db.execute("ATTACH ? AS candidate", (readonly(args.candidate),))
        records = db.execute("""
            SELECT b.appid,b.source_id,b.cpu,b.gpu,b.ram_mib,b.gpu_vram_condition,b.extra_hardware_conditions,
                a.source_id,a.cpu,a.gpu,a.ram_mib,a.gpu_vram_condition,a.extra_hardware_conditions,
                c.source_id,c.cpu,c.gpu,c.ram_mib,c.gpu_vram_condition,c.extra_hardware_conditions
            FROM main.titles b JOIN candidate.titles c USING(appid)
            LEFT JOIN legacy.requirements a ON a.appid=b.appid AND a.platform='windows' AND a.tier='minimum'
            ORDER BY b.appid
        """)
        totals = {k: Counter() for k in ("approvedToFreshG0", "freshG0ToCandidate", "approvedToCandidate")}
        for _, *values in records:
            approved, prior, new = values[:6], values[6:12], values[12:]
            for stats, (a, b) in zip(totals.values(), ((approved, prior), (prior, new), (approved, new))):
                stats["titles"] += 1
                stats["changed"] += int(a != b)
                if b[1] == '{"options": [], "unparsed_alternative": true}':
                    stats["unresolvedCpuMarkers"] += 1
                    b = [b[0], None, *b[2:]]
                stats["allThreeBefore"] += int(all(a[1:4]))
                stats["allThreeAfter"] += int(all(b[1:4]))
                for key, x, y in zip(("source", "cpu", "gpu", "ram", "memoryFlag", "extraFlag"), a, b):
                    if x != y:
                        stats[key + ("Gained" if not x else "Lost" if not y else "Revised")] += 1
        if any(s["titles"] != 154152 for s in totals.values()):
            raise ValueError("Incomplete title cohort")
        results = {"g0": G0, "snapshot": SNAPSHOT, "exactFreshG0Matches": count, "comparisons": totals,
                   "approved": compatibility_sha256(db, "main"), "candidate": compatibility_sha256(db, "candidate")}
    print(json.dumps(totals))
    record("history", results, args)


if __name__ == "__main__":
    main()
