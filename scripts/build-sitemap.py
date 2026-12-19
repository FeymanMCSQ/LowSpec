"""Generate static prototype/public/sitemap.xml from the approved release catalogue.

Includes the homepage plus the top standalone popular Steam games (excluding
non-games/DLCs/software in catalogue_classifications), keeping the sitemap
compact, fast, and zero-cost on static edge storage.
"""

import argparse
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "web/releases/catalogue.sqlite"
DEFAULT_OUT = ROOT / "prototype/public/sitemap.xml"
SITE_ORIGIN = "https://lowspecgames.com"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--limit", type=int, default=2000)
    args = parser.parse_args()

    today = date.today().isoformat()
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
                LIMIT ?
                """,
                (args.limit,),
            ).fetchall()
        else:
            rows = db.execute(
                "SELECT appid FROM discovery_titles ORDER BY position ASC, appid ASC LIMIT ?",
                (args.limit,),
            ).fetchall()

    public_dir = args.output.parent
    guide_paths = sorted(
        f"/{p.parent.relative_to(public_dir).as_posix()}/"
        for folder in ("games-for", "guides", "alternatives")
        for p in (public_dir / folder).glob("*/index.html")
        if (public_dir / folder).exists()
    )

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        f"  <url><loc>{SITE_ORIGIN}/</loc><lastmod>{today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>",
    ]
    for gpath in guide_paths:
        lines.append(
            f"  <url><loc>{SITE_ORIGIN}{gpath}</loc><lastmod>{today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>"
        )
    for (appid,) in rows:
        lines.append(
            f"  <url><loc>{SITE_ORIGIN}/game/{appid}</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>"
        )
    lines.append("</urlset>")
    args.output.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {args.output} with {1 + len(guide_paths) + len(rows)} URLs ({len(guide_paths)} guide pages + {len(rows)} games).")


if __name__ == "__main__":
    main()
