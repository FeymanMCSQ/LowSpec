"""Generate split static XML sitemaps from the approved release catalogue.

Writes a W3C sitemap index at prototype/public/sitemap.xml pointing to:
- sitemap-guides.xml: homepage + all human-written SEO guides (crawled first)
- sitemap-games.xml: top high-signal Steam game pages (prioritizing real-world
  video-tested titles in community-tests.json, then top discovery_titles)
"""

import argparse
import json
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "web/releases/catalogue.sqlite"
DEFAULT_OUT = ROOT / "prototype/public/sitemap.xml"
COMMUNITY_TESTS = ROOT / "prototype/public/data/community-tests.json"
SITE_ORIGIN = "https://lowspecgames.com"


def load_community_appids() -> set[int]:
    if not COMMUNITY_TESTS.exists():
        return set()
    try:
        data = json.loads(COMMUNITY_TESTS.read_text(encoding="utf-8"))
        return {int(k) for k in (data.get("games") or {}).keys() if str(k).isdigit()}
    except Exception:
        return set()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--limit", type=int, default=300)
    args = parser.parse_args()

    today = date.today().isoformat()
    tested_appids = load_community_appids()

    with closing(sqlite3.connect(args.db.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        has_cls = db.execute(
            "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='catalogue_classifications'"
        ).fetchone() is not None
        if has_cls:
            rows = db.execute(
                """
                SELECT d.appid
                FROM discovery_titles d
                LEFT JOIN catalogue_classifications cc ON cc.appid = d.appid
                WHERE coalesce(cc.exclude_from_recommendations, 0) = 0
                ORDER BY d.position ASC, d.appid ASC
                LIMIT 5000
                """
            ).fetchall()
        else:
            rows = db.execute(
                "SELECT appid FROM discovery_titles ORDER BY position ASC, appid ASC LIMIT 5000"
            ).fetchall()

    popular_appids = [int(appid) for (appid,) in rows]
    # Prioritize real-world video-tested titles first (ordered by popularity),
    # then fill remaining slots with top popular Steam games up to args.limit.
    tested_popular = [a for a in popular_appids if a in tested_appids]
    other_popular = [a for a in popular_appids if a not in tested_appids]
    # Ensure core flagship games are included up to limit (cap video-tested share at 180 so top Steam classics stay included too)
    selected_tested = tested_popular[: min(180, args.limit)]
    selected_other = other_popular[: max(0, args.limit - len(selected_tested))]
    selected_games = selected_tested + selected_other

    public_dir = args.output.parent
    guide_paths = sorted(
        f"/{p.parent.relative_to(public_dir).as_posix()}/"
        for folder in ("games-for", "guides", "alternatives")
        for p in (public_dir / folder).glob("*/index.html")
        if (public_dir / folder).exists()
    )

    # 1) sitemap-guides.xml (homepage + curated SEO guides)
    guides_xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        f"  <url><loc>{SITE_ORIGIN}/</loc><lastmod>{today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>",
    ]
    for gpath in guide_paths:
        guides_xml.append(
            f"  <url><loc>{SITE_ORIGIN}{gpath}</loc><lastmod>{today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>"
        )
    guides_xml.append("</urlset>")
    guides_out = public_dir / "sitemap-guides.xml"
    guides_out.write_text("\n".join(guides_xml) + "\n", encoding="utf-8")

    # 2) sitemap-games.xml (high-signal Steam game pages)
    games_xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for appid in selected_games:
        priority = "0.8" if appid in tested_appids else "0.7"
        games_xml.append(
            f"  <url><loc>{SITE_ORIGIN}/game/{appid}</loc><changefreq>monthly</changefreq><priority>{priority}</priority></url>"
        )
    games_xml.append("</urlset>")
    games_out = public_dir / "sitemap-games.xml"
    games_out.write_text("\n".join(games_xml) + "\n", encoding="utf-8")

    # 3) sitemap.xml (W3C sitemapindex)
    index_xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        f"  <sitemap><loc>{SITE_ORIGIN}/sitemap-guides.xml</loc><lastmod>{today}</lastmod></sitemap>",
        f"  <sitemap><loc>{SITE_ORIGIN}/sitemap-games.xml</loc><lastmod>{today}</lastmod></sitemap>",
        "</sitemapindex>",
    ]
    args.output.write_text("\n".join(index_xml) + "\n", encoding="utf-8")
    print(
        f"Wrote sitemap index ({args.output.name}): "
        f"{guides_out.name} ({1 + len(guide_paths)} URLs: / + {len(guide_paths)} guides), "
        f"{games_out.name} ({len(selected_games)} games: {len(selected_tested)} video-tested + {len(selected_other)} top popular)."
    )


if __name__ == "__main__":
    main()
