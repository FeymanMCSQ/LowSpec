"""Build provenance-backed web/external-requirements-supplement.json.

Stores ONLY normalized structured compatibility requirements plus full source
provenance (URL, retrieval date, edition, platform, tier, evidence category,
confidence, license/rights). Never stores raw restricted publisher prose.

Usage:
  python scripts/reliability/build-external-supplement.py \
      --live-top50 /path/to/local/live_steam_top50.json \
      --live-p2 /path/to/local/live_steam_p2_noreq.json \
      --output web/external-requirements-supplement.json

Local input JSON files are kept outside the repository (e.g. in a private
scratch directory) so raw publisher prose is never committed to git.
Each entry in the input JSON maps string AppID -> {
  "source_url": str,
  "retrieved_at": ISO-8601 UTC str,
  "min_text_private": str (optional raw Windows minimum requirements text parsed locally),
  "parsed": dict (optional fallback when min_text_private is not provided)
}.
"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from steam_pipeline.normalize import parse_requirements

DEFAULT_OUT_PATH = ROOT / "web/external-requirements-supplement.json"


def build_entry(
    *,
    appid,
    source_id,
    source_name,
    source_url,
    retrieved_at,
    evidence_category,
    confidence,
    apply_mode,
    parsed,
    reason,
    edition="standard",
    platform="windows",
    tier="minimum",
):
    return {
        "appid": int(appid),
        "platform": platform,
        "tier": tier,
        "edition": edition,
        "evidence_category": evidence_category,
        "source_id": source_id,
        "source_name": source_name,
        "source_url": source_url,
        "retrieved_at": retrieved_at,
        "confidence": confidence,
        "license_and_rights": "Normalized structured compatibility facts only (no raw publisher text). Private candidate evaluation; redistribution_status=unverified_private_candidate.",
        "apply_mode": apply_mode,
        "parsed": {
            "cpu": parsed["cpu"],
            "gpu": parsed["gpu"],
            "ram_mib": parsed["ram_mib"],
            "gpu_vram_condition": bool(parsed.get("gpu_vram_condition", False)),
            "extra_hardware_conditions": bool(parsed.get("extra_hardware_conditions", False)),
        },
        "reason": reason,
    }


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Build normalized external requirements supplement JSON from local evidence files."
    )
    parser.add_argument(
        "--live-top50",
        type=Path,
        required=True,
        help="Path to local JSON containing private Steam appdetails snapshots for P0/P1 targeted games.",
    )
    parser.add_argument(
        "--live-p2",
        type=Path,
        required=True,
        help="Path to local JSON containing private Steam appdetails snapshots for missing-snapshot P2 games.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUT_PATH,
        help=f"Output supplement JSON path (default: {DEFAULT_OUT_PATH}).",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    if not args.live_top50.exists():
        raise FileNotFoundError(f"--live-top50 file not found: {args.live_top50}")
    if not args.live_p2.exists():
        raise FileNotFoundError(f"--live-p2 file not found: {args.live_p2}")

    entries = []
    live_top50 = json.loads(args.live_top50.read_text(encoding="utf-8"))
    live_p2 = json.loads(args.live_p2.read_text(encoding="utf-8"))

    # 1. Standalone P1 game missing from Dec 2026 CSV snapshot: 2248760 (Car For Sale Simulator 2023)
    if "2248760" in live_top50 and live_top50["2248760"].get("min_text_private"):
        info = live_top50["2248760"]
        parsed = parse_requirements(info["min_text_private"])
        entries.append(build_entry(
            appid=2248760,
            source_id="official-steam-appdetails-2026-12",
            source_name="Steam Store Official appdetails API",
            source_url=info["source_url"],
            retrieved_at=info["retrieved_at"],
            evidence_category="official_requirements",
            confidence="official_primary",
            apply_mode="fill_missing",
            parsed=parsed,
            reason="Standalone P1 game absent from December 2026 CSV snapshot; recovered from live official Steam Store appdetails.",
        ))

    # 2. Official Steam Store requirement updates verified on live Steam appdetails (stricter/updated minimums)
    for appid, note in [
        (457140, "Publisher updated official Steam Windows minimum RAM from 4 GB to 8 GB (8192 MiB)."),
        (108600, "Publisher updated official Steam Windows minimum to dedicated graphics card with 4 GB VRAM minimum, OpenGL 2.1, and GLSL 1.2 (retained as unparsed)."),
    ]:
        info = live_top50.get(str(appid))
        if info and info.get("min_text_private"):
            parsed = parse_requirements(info["min_text_private"])
            entries.append(build_entry(
                appid=appid,
                source_id="official-steam-appdetails-2026-12",
                source_name="Steam Store Official appdetails API",
                source_url=info["source_url"],
                retrieved_at=info["retrieved_at"],
                evidence_category="official_requirements",
                confidence="official_primary",
                apply_mode="official_refresh",
                parsed=parsed,
                reason=note,
            ))

    # 3. Standalone P2 games absent from Dec 2026 CSV snapshot with official live Steam appdetails requirements
    for s_id, info in sorted(live_p2.items(), key=lambda kv: int(kv[0])):
        if info.get("min_text_private"):
            parsed = parse_requirements(info["min_text_private"])
        else:
            parsed = info.get("parsed")
        if not parsed or (parsed.get("cpu") is None and parsed.get("gpu") is None and parsed.get("ram_mib") is None):
            continue
        entries.append(build_entry(
            appid=int(s_id),
            source_id="official-steam-appdetails-2026-12",
            source_name="Steam Store Official appdetails API",
            source_url=info["source_url"],
            retrieved_at=info["retrieved_at"],
            evidence_category="official_requirements",
            confidence="official_primary",
            apply_mode="fill_missing",
            parsed=parsed,
            reason="Standalone P2 game absent from December 2026 CSV snapshot; recovered from live official Steam Store appdetails.",
        ))

    # 4. Official Publisher Support Page: World of Warships (552990) — Wargaming Official Support
    # Note: Wargaming lists DirectX 11 only in the Audio Card row, not Graphics; no graphics runtime_api is asserted here.
    wows_parsed = {
        "cpu": ["amd athlon x4 970", "intel core i3-3210"],
        "gpu": {
            "options": [
                {"model": "nvidia gt 640", "vram_mib": 2048},
                {"model": "amd radeon r7 240", "vram_mib": 2048},
                {"model": "intel uhd graphics 630", "vram_mib": 2048},
            ],
            "unparsed_alternative": False,
        },
        "ram_mib": 6144,
        "gpu_vram_condition": False,
        "extra_hardware_conditions": False,
    }
    entries.append(build_entry(
        appid=552990,
        source_id="official-publisher-support-2026-12",
        source_name="Wargaming Official Support (World of Warships System Requirements)",
        source_url="https://eu.wargaming.net/support/en/products/wows/article/10288/",
        retrieved_at="2026-12-19T04:23:00Z",
        evidence_category="official_requirements",
        confidence="official_publisher_support",
        apply_mode="official_refresh",
        parsed=wows_parsed,
        reason="Official Wargaming support article supplies structured Windows minimum CPU/GPU/VRAM/RAM without Steam's leading resolution prefix ambiguity (audio-only DX11 omitted from graphics).",
    ))

    entries.sort(key=lambda e: (e["appid"], e["platform"], e["tier"]))
    payload = {
        "schemaVersion": 1,
        "generatedAt": "2026-12-19T05:25:00Z",
        "sources": [
            {
                "id": "official-steam-appdetails-2026-12",
                "name": "Steam Store Official appdetails API",
                "evidence_category": "official_requirements",
                "url": "https://store.steampowered.com/api/appdetails",
                "license": "First-party Steam Store metadata; normalized structured fields only",
                "upstream_rights": "unverified",
            },
            {
                "id": "official-publisher-support-2026-12",
                "name": "Official Publisher & Developer Support Pages",
                "evidence_category": "official_requirements",
                "url": "https://eu.wargaming.net/support/en/products/wows/article/10288/",
                "license": "First-party publisher documentation; normalized factual hardware thresholds only",
                "upstream_rights": "unverified",
            },
        ],
        "entryCount": len(entries),
        "entries": entries,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {args.output} with {len(entries)} provenance-backed entries.")
    for e in entries:
        print(f"  {e['appid']:8d} [{e['apply_mode']:16s}] {e['source_id']} | ram={e['parsed']['ram_mib']}")


if __name__ == "__main__":
    main()
