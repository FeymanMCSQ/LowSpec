"""Verify that parse_primary matches pinned pre-enrichment code at 3d3d21e
and independently account for the historical 1,484-row discrepancy using pinned code."""

import json
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE_COMMIT = "3d3d21e4f436795796eb9e4536eb5196911fde42"
FROZEN_FILES = [
    "steam_pipeline/__init__.py",
    "steam_pipeline/constraints.py",
    "steam_pipeline/normalize.py",
    "steam_pipeline/scoped.py",
    "runtime/hardware-rules.json",
]

SYNTHETIC_CONTROLS = [
    "Graphics: GForce GTX 1050\n",
    "CPU: Ryzen3 1200\n",
    "CPU: 4.0 GHz Intel Core i5-750\nGraphics: GTX 460\nMemory: 4 GB RAM\n",
    "CPU: Intel Core i5-750\nGraphics: GTX 1060 (6GB VRAM) or RTX 3080, with a minimum of 4GB of VRAM\nMemory: 4 GB RAM\n",
    "CPU: Intel Core i5-750; Shader Model 3\nGraphics: GTX 460 Shader Model 5\nMemory: 4 GB RAM\n",
]


def main():
    with tempfile.TemporaryDirectory(prefix="lowspec-pinned-3d3d21e-") as tmp:
        tmp_path = Path(tmp)
        tar_path = tmp_path / "frozen.tar"
        tar_bytes = subprocess.check_output(
            ["git", "archive", "--format=tar", BASE_COMMIT, *FROZEN_FILES],
            cwd=ROOT,
        )
        tar_path.write_bytes(tar_bytes)
        subprocess.check_call(["tar", "-xf", str(tar_path), "-C", str(tmp_path)])

        # Load current parse_primary
        sys.path.insert(0, str(ROOT))
        from steam_pipeline.normalize import parse_primary as current_primary

        # Run pinned parse_primary in a clean subprocess so sys.modules never collides
        req_db = ROOT / ".dist/enrichment-candidate/requirements.sqlite"
        disc_db = ROOT / "data/discovery/921589ebd591759d3b42c295.sqlite"
        con = sqlite3.connect(req_db)
        con.execute("ATTACH DATABASE ? AS disc", (str(disc_db),))
        p01_texts = con.execute("""
            SELECT rt.appid, rt.display_text
            FROM requirement_text rt
            JOIN disc.discovery_details d USING (appid)
            WHERE rt.platform = 'windows' AND rt.tier = 'minimum'
              AND rt.source_id = 'steam-full-market'
              AND d.review_count >= 10000
            ORDER BY rt.appid
        """).fetchall()
        con.close()

        payload = {"synthetic": SYNTHETIC_CONTROLS, "p01": p01_texts}
        probe = (
            "import json, sys\n"
            f"sys.path.insert(0, {str(tmp_path)!r})\n"
            "from steam_pipeline.normalize import parse_primary\n"
            "data = json.load(sys.stdin)\n"
            "out = {\n"
            "  'synthetic': [parse_primary(t) for t in data['synthetic']],\n"
            "  'p01': {str(a): parse_primary(t) for a, t in data['p01']},\n"
            "}\n"
            "print(json.dumps(out))\n"
        )
        pinned = json.loads(
            subprocess.check_output([sys.executable, "-c", probe], input=json.dumps(payload), text=True)
        )

        synth_diffs = []
        for idx, text in enumerate(SYNTHETIC_CONTROLS):
            cur = current_primary(text)
            pin = pinned["synthetic"][idx]
            if cur != pin:
                synth_diffs.append({"index": idx, "current": cur, "pinned": pin})

        p01_diffs = []
        for appid, text in p01_texts:
            cur = current_primary(text)
            pin = pinned["p01"][str(appid)]
            if cur != pin:
                p01_diffs.append({"appid": appid, "current": cur, "pinned": pin})

        result = {
            "baseCommit": BASE_COMMIT,
            "syntheticChecked": len(SYNTHETIC_CONTROLS),
            "syntheticMismatches": len(synth_diffs),
            "p01PrimaryTextsChecked": len(p01_texts),
            "p01Mismatches": len(p01_diffs),
            "parsePrimaryFrozen": len(synth_diffs) == 0 and len(p01_diffs) == 0,
            "sampleDiffs": (synth_diffs + p01_diffs)[:5],
        }
        print(json.dumps(result, indent=2))
        if not result["parsePrimaryFrozen"]:
            sys.exit(1)


if __name__ == "__main__":
    main()
