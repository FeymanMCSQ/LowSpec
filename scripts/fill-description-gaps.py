"""Cache official Steam descriptions for gaps in the pinned catalogue."""

import argparse
import json
import sqlite3
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from prototype.prepare_metadata import Description


def fetch_description(appid):
    url = f"https://store.steampowered.com/api/appdetails?appids={appid}&l=english"
    try:
        with urllib.request.urlopen(url, timeout=12) as response:
            item = json.load(response).get(str(appid), {})
        data = item.get("data") if item.get("success") else None
        if not data:
            return appid, None
        text = None
        for field in ("short_description", "about_the_game", "detailed_description"):
            extractor = Description()
            extractor.feed(data.get(field) or "")
            extractor.close()
            text = extractor.text()
            if text:
                break
        if text:
            return appid, {"description": text, "source": url}
    except (OSError, ValueError, urllib.error.HTTPError):
        pass
    return appid, None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=Path(".dist/private-recommendations.sqlite"))
    parser.add_argument("--output", type=Path, default=Path("web/game-description-supplements.json"))
    parser.add_argument("--limit", type=int, default=100)
    args = parser.parse_args()
    saved = json.loads(args.output.read_text(encoding="utf-8")) if args.output.exists() else {
        "source": "Official Steam Store appdetails, English",
        "scope": "Descriptions missing from the approved Steam catalogue",
        "games": {},
    }
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        candidates = db.execute("""
            SELECT m.appid FROM game_metadata m JOIN discovery_titles d USING (appid)
            WHERE m.description IS NULL OR length(trim(m.description)) = 0
            ORDER BY d.position
        """)
        ids = [appid for appid, in candidates if str(appid) not in saved["games"]][:args.limit]
    with ThreadPoolExecutor(max_workers=2) as executor:
        for appid, result in executor.map(fetch_description, ids):
            if result:
                result["retrieved"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
                saved["games"][str(appid)] = result
            time.sleep(0.25)
    args.output.write_text(json.dumps(saved, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(saved['games'])} descriptions cached, {len(ids)} gaps checked.")


if __name__ == "__main__":
    main()
