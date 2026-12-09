"""Export local, non-text diagnostic flags for the selected Windows minimums."""

import argparse
import json
from pathlib import Path

from steam_pipeline.ingest import appid, source_requirements
from steam_pipeline.inputs import HARDWARE_ADAPTERS, obtain, read_lock
from steam_pipeline.normalize import requirement_fields
from steam_pipeline.requirements_audit import PATTERNS, read_rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    args = parser.parse_args()
    selected = read_rows(args.snapshot)
    observed = {}
    for source in read_lock(Path("sources.lock.json"))["sources"]:
        if source["adapter"] in HARDWARE_ADAPTERS | {"fronkon"}:
            continue
        for raw_id, platforms in source_requirements(source, obtain(Path("data/raw"), source)):
            key = appid(raw_id)
            if key not in selected or selected[key][0] != source["id"] or key in observed:
                continue
            raw = platforms.get("windows", {}).get("minimum")
            if not raw:
                continue
            fields, _ = requirement_fields(raw)
            observed[key] = {
                kind: {
                    "labelled": bool(fields.get(kind)),
                    "looks_named": bool(PATTERNS[kind]["named_model_syntax"].search(fields.get(kind, ""))),
                }
                for kind in ("cpu", "gpu")
            }
    if set(observed) != set(selected):
        raise ValueError("Could not match selected requirements with their original sources.")
    print(json.dumps(observed, separators=(",", ":")))


if __name__ == "__main__":
    main()
