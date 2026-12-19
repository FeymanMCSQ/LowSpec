"""Build provenance-backed data/enrichment/external-requirements.json.

Stores ONLY normalized structured compatibility requirements plus full source
provenance (URL, retrieval date, edition, platform, tier, evidence category,
confidence, license/rights). Never stores raw restricted publisher prose.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from steam_pipeline.normalize import parse_requirements

SCRATCH = Path(r"C:\Users\Sibghat Ullah\.gemini\antigravity\brain\4474b403-9429-4252-a386-e31fe8aaaf10\scratch")
OUT_PATH = ROOT / "web/external-requirements-supplement.json"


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


def main():
    entries = []
    live_top50 = json.loads((SCRATCH / "live_steam_top50.json").read_text(encoding="utf-8"))
    live_p2 = json.loads((SCRATCH / "live_steam_p2_noreq.json").read_text(encoding="utf-8"))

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
        (108600, "Publisher updated official Steam Windows minimum VRAM to 4 GB (4096 MiB) with OpenGL 2.1."),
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
    wows_parsed = {
        "cpu": ["amd athlon x4 970", "intel core i3-3210"],
        "gpu": {
            "options": [
                {"model": "nvidia gt 640", "vram_mib": 2048},
                {"model": "amd radeon r7 240", "vram_mib": 2048},
                {"model": "intel uhd graphics 630", "vram_mib": 2048},
            ],
            "unparsed_alternative": False,
            "runtime_api": "11",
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
        reason="Official Wargaming support article supplies structured Windows minimum CPU/GPU/VRAM/RAM without Steam's leading resolution prefix ambiguity.",
    ))

    entries.sort(key=lambda e: (e["appid"], e["platform"], e["tier"]))
    payload = {
        "schemaVersion": 1,
        "generatedAt": "2026-12-19T04:26:00Z",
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
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_PATH} with {len(entries)} provenance-backed entries.")
    for e in entries:
        print(f"  {e['appid']:8d} [{e['apply_mode']:16s}] {e['source_id']} | ram={e['parsed']['ram_mib']}")


if __name__ == "__main__":
    main()
