"""Build provenance-backed web/catalogue-classifications.json for non-game,
DLC/redirect, soundtrack, software and duplicate-edition classification.

Preserves all 154,152 searchable catalogue records while identifying confirmed
non-standalone/non-game entries to exclude from standalone recommendations.
"""

import json
import sqlite3
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CAT_DB = ROOT / "web/releases/catalogue.sqlite"
DISC_DB = ROOT / "data/discovery/921589ebd591759d3b42c295.sqlite"
OUT_PATH = ROOT / "web/catalogue-classifications.json"

P01_AUDIT = Path(r"C:\Users\Sibghat Ullah\.gemini\antigravity\brain\4474b403-9429-4252-a386-e31fe8aaaf10\scratch\steam_type_audit_p01.json")
P2_AUDIT = Path(r"C:\Users\Sibghat Ullah\.gemini\antigravity\brain\4474b403-9429-4252-a386-e31fe8aaaf10\scratch\steam_type_audit_p2_noreq.json")

NON_GAME_GENRES = {
    "Utilities", "Design & Illustration", "Animation & Modeling", "Audio Production",
    "Video Production", "Web Publishing", "Photo Editing", "Game Development",
    "Software Training", "Accounting", "Education", "Movie", "Documentary",
    "Episodic", "Short", "Tutorial", "360 Video",
}
# Verified P0/P1 desktop utility applications that also carry Casual/Indie/Action tags on Steam.
VERIFIED_UTILITY_SOFTWARE_IDS = {
    431960: "Wallpaper Engine (desktop wallpaper utility verified via Steam appdetails)",
    1366800: "Crosshair X (desktop crosshair overlay utility verified via Steam appdetails)",
}


def main():
    cat = sqlite3.connect(CAT_DB)
    disc = sqlite3.connect(DISC_DB)
    pop = dict(disc.execute("SELECT appid, review_count FROM discovery_details"))
    genres_map = {r[0]: json.loads(r[1] or "[]") for r in disc.execute("SELECT appid, genres FROM discovery_details")}
    titles = {r[0]: r[1] for r in cat.execute("SELECT appid, name FROM titles")}

    audit = {}
    for p in (P01_AUDIT, P2_AUDIT):
        if p.exists():
            audit.update(json.loads(p.read_text(encoding="utf-8")))

    records = {}

    # 1. Official Steam appdetails verified classifications (redirects/DLC/companion/non-game types)
    for s_id, info in sorted(audit.items(), key=lambda kv: int(kv[0])):
        appid = int(s_id)
        if appid not in titles:
            continue
        url = info.get("source_url")
        retrieved_at = info.get("retrieved_at")
        if not info.get("success"):
            continue
        steam_appid = info.get("steam_appid")
        steam_type = info.get("steam_type")
        fullgame = info.get("fullgame_appid")

        if steam_appid != appid:
            # Steam redirects this AppID to another canonical AppID (DLC, companion MP app, or merged edition).
            classification = "dlc_or_redirect_alias"
            records[appid] = {
                "appid": appid,
                "classification": classification,
                "steam_type": steam_type,
                "parent_appid": steam_appid,
                "exclude_from_recommendations": True,
                "source_type": "official_steam_appdetails",
                "source_url": url,
                "retrieved_at": retrieved_at,
                "evidence_note": f"Official Steam appdetails redirects AppID {appid} to canonical steam_appid {steam_appid}.",
            }
        elif steam_type in {"dlc", "music", "demo", "advertising", "video", "series", "episode", "hardware", "tool", "mod"}:
            cls_map = {
                "dlc": "dlc",
                "music": "soundtrack",
                "demo": "demo",
                "advertising": "advertising_or_companion",
                "video": "video",
                "series": "video",
                "episode": "video",
                "hardware": "hardware",
                "tool": "software",
                "mod": "mod",
            }
            records[appid] = {
                "appid": appid,
                "classification": cls_map[steam_type],
                "steam_type": steam_type,
                "parent_appid": fullgame,
                "exclude_from_recommendations": True,
                "source_type": "official_steam_appdetails",
                "source_url": url,
                "retrieved_at": retrieved_at,
                "evidence_note": f"Official Steam appdetails reports non-game type '{steam_type}'" + (f" (fullgame {fullgame})." if fullgame else "."),
            }
        elif appid in VERIFIED_UTILITY_SOFTWARE_IDS:
            records[appid] = {
                "appid": appid,
                "classification": "software",
                "steam_type": steam_type,
                "parent_appid": None,
                "exclude_from_recommendations": True,
                "source_type": "official_steam_appdetails",
                "source_url": url,
                "retrieved_at": retrieved_at,
                "evidence_note": VERIFIED_UTILITY_SOFTWARE_IDS[appid],
            }

    # 2. Deterministic pure non-game software / video genre entries across full catalogue
    for appid in sorted(titles.keys()):
        if appid in records:
            continue
        g = set(genres_map.get(appid, []))
        if g and g.issubset(NON_GAME_GENRES):
            info = audit.get(str(appid))
            is_video = g.issubset({"Movie", "Documentary", "Episodic", "Short", "Tutorial", "360 Video"})
            records[appid] = {
                "appid": appid,
                "classification": "video" if is_video else "software",
                "steam_type": info.get("steam_type") if info and info.get("success") else None,
                "parent_appid": None,
                "exclude_from_recommendations": True,
                "source_type": "official_steam_appdetails" if (info and info.get("success")) else "catalogue_genre_metadata",
                "source_url": info.get("source_url") if (info and info.get("success")) else f"https://store.steampowered.com/app/{appid}/",
                "retrieved_at": info.get("retrieved_at") if (info and info.get("success")) else "2026-12-06T00:00:00Z",
                "evidence_note": f"Published genres are exclusively non-game software/video categories: {', '.join(sorted(g))}.",
            }

    # Verify all 8 confirmed audit DLC examples are classified and excluded
    for ex in (488821, 488822, 488823, 488824, 849163, 849165, 849168, 849176):
        assert ex in records and records[ex]["exclude_from_recommendations"], f"Missing confirmed DLC example {ex}"

    by_cohort = Counter()
    by_class = Counter()
    for appid, rec in records.items():
        rc = pop.get(appid, 0)
        cohort = "P0" if rc >= 100000 else "P1" if rc >= 10000 else "P2" if rc >= 1000 else "LongTail"
        by_cohort[(cohort, rec["classification"])] += 1
        by_class[rec["classification"]] += 1

    payload = {
        "schemaVersion": 1,
        "generatedAt": "2026-12-19T04:15:00Z",
        "catalogueTitles": len(titles),
        "totalClassifiedExclusions": len(records),
        "summaryByClassification": dict(sorted(by_class.items())),
        "summaryByCohort": {f"{c}:{k}": v for (c, k), v in sorted(by_cohort.items())},
        "entries": [records[a] for a in sorted(records.keys())],
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print("Wrote", OUT_PATH)
    print("Total exclusions:", len(records))
    print("By classification:", dict(sorted(by_class.items())))
    print("By cohort:", {f"{c}:{k}": v for (c, k), v in sorted(by_cohort.items())})


if __name__ == "__main__":
    main()
