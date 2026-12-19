"""Build the playable catalogue's genre index from the pinned Steam fields."""

import argparse
import hashlib
import heapq
import json
import re
import sqlite3
from collections import Counter
from contextlib import closing
from datetime import date
from pathlib import Path


FEATURED = ("Action", "RPG", "Strategy", "Simulation", "Adventure", "Puzzle", "Racing", "Horror")
BROAD = (*FEATURED, "Sports", "Casual", "Indie")
# Genres describe gameplay. Mechanics describe recurring player actions.
# Themes (Halloween, Dark), styles (Anime, Pixel Graphics), and modes
# (Singleplayer, Co-op) are display metadata and provide no membership votes.
TAGS = {
    "Puzzle": ("puzzle", "puzzle-platformer", "logic", "sokoban"),
    "Racing": ("racing", "automobile sim", "kart racing"),
    "Horror": ("horror", "survival horror", "psychological horror", "action horror"),
    "Cooking": ("cooking",),
    "Farming": ("farming sim", "agriculture"),
    "Management": ("management", "resource management", "city builder", "colony sim", "time management"),
    "Visual Novel": ("visual novel",),
    "Interactive Fiction": ("interactive fiction", "text-based", "choose your own adventure"),
    "Platformer": ("platformer", "2d platformer", "3d platformer", "precision platformer", "puzzle-platformer"),
    "Roguelike": ("roguelike", "roguelite", "action roguelike", "traditional roguelike", "roguelike deckbuilder"),
    "Survival": ("survival", "open world survival craft"),
    "Crafting": ("crafting", "open world survival craft"),
    "Shooter": ("shooter", "fps", "third-person shooter", "arena shooter", "twin stick shooter", "shoot 'em up", "boomer shooter"),
    "Tower Defence": ("tower defense", "tower defence"),
    "Deckbuilding": ("deckbuilding", "deckbuilder", "roguelike deckbuilder"),
    "Metroidvania": ("metroidvania",),
    "Point & Click": ("point & click",),
    "Hidden Object": ("hidden object",),
    "Rhythm": ("rhythm", "music-based procedural generation"),
    "Turn-Based Tactics": ("turn-based tactics", "tactical rpg", "turn-based strategy"),
    "City Building": ("city builder",),
    "Stealth": ("stealth",),
    "Sandbox": ("sandbox",),
    "Fighting": ("fighting", "2d fighter", "3d fighter", "traditional fighting"),
    "Beat 'em up": ("beat 'em up",),
    "Action RPG": ("action rpg",),
    "Turn-Based RPG": ("turn-based rpg", "jrpg", "party-based rpg"),
    "Real-Time Strategy": ("rts", "real-time strategy"),
    "Grand Strategy": ("grand strategy", "4x"),
    "Bullet Hell": ("bullet hell",),
    "Dungeon Crawler": ("dungeon crawler",),
    "Automation": ("automation", "factory"),
}
MECHANICS = {"Crafting", "Stealth"}
BROAD_SIGNALS = {
    "Action": ("action", "action-adventure", "shooter", "hack and slash"),
    "RPG": ("rpg", "jrpg", "action rpg", "tactical rpg"),
    "Strategy": ("strategy", "turn-based strategy", "grand strategy", "real time tactics", "rts"),
    "Simulation": ("simulation", "life sim", "immersive sim", "management", "farming sim", "cooking"),
    "Adventure": ("adventure", "action-adventure", "exploration", "point & click"),
}
DESCRIPTION = {name: re.compile(pattern) for name, pattern in {
    "Horror": r"\b(?:(?:psychological|survival|action|comedy) horror|horror (?:game|experience|adventure|comedy|visual novel|tragicomedy)|(?:terrifying|gruesome) encounters)\b",
    "Cooking": r"\b(?:cook(?:ing)? (?:and serv\w+|game|simulator|meals|dishes)|grill\w* patties|(?:prepare|serve) (?:\w+ ){0,2}(?:meals|food|orders|dishes)|chop ingredients)\b",
    "Farming": r"\b(?:farming (?:sim|experience|game)|(?:grow|harvest|plant) (?:\w+ ){0,2}crops|tend (?:\w+ ){0,2}(?:farm|crops))\b",
    "Management": r"\b(?:management (?:game|sim)|(?:manage|run) your own (?:\w+ ){0,2}(?:restaurant|business|company|shop|colony))\b",
    "Puzzle": r"\b(?:puzzle[- ]platformer|puzzle (?:game|adventure)|(?:solve|solving) (?:\w+ ){0,2}puzzles)\b",
    "Visual Novel": r"\bvisual novel\b",
    "Interactive Fiction": r"\b(?:interactive fiction|text adventure)\b",
    "Platformer": r"\b(?:2d |3d |precision )?platformer\b",
    "Roguelike": r"\brogue[- ]?(?:like|lite)\b",
    "Shooter": r"\b(?:first.person|third.person|twin.stick|arena) shooter\b",
    "Tower Defence": r"\btower defen[cs]e\b",
    "Racing": r"\b(?:racing (?:game|sim)|kart rac\w+|race against)\b",
}.items()}
CLASSES = tuple(dict.fromkeys((*BROAD, *TAGS)))
BITS = {name: 1 << index for index, name in enumerate(CLASSES)}
FACETS = Path(__file__).with_name("preferences.json")
PREFERENCES = json.loads(FACETS.read_text("utf8"))
MONTH = {name: i for i, name in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}


def release_key(value):
    try:
        month, day, year = (value or "").replace(",", "").split()
        stamp = date(int(year), MONTH[month], int(day))
        return stamp.year * 10000 + stamp.month * 100 + stamp.day
    except (KeyError, ValueError):
        return None


def signals(tags, labels):
    # Two bits per preference. Preserve weak evidence outside hard membership.
    ranks = {tag.casefold(): i for i, tag in reversed(list(enumerate(tags)))}
    packed = 0
    for i, name in enumerate(PREFERENCES):
        rank = ranks.get(name.casefold(), 100)
        if name in ("Open World", "Survival", "Crafting"):
            rank = min(rank, ranks.get("open world survival craft", 100))
        strength = 3 if rank < 5 else 2 if rank < 10 or name in labels else int(rank < 100)
        packed |= strength << (2 * i)
    return packed


SCHEMA = """
CREATE TABLE IF NOT EXISTS discovery_genre_cards (
    genre TEXT PRIMARY KEY, kind TEXT NOT NULL, bit INTEGER NOT NULL,
    members INTEGER NOT NULL, cover_appid INTEGER REFERENCES titles(appid), featured INTEGER,
    version TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS discovery_genre_members (
    appid INTEGER PRIMARY KEY REFERENCES titles(appid), mask INTEGER NOT NULL,
    released INTEGER, signals INTEGER NOT NULL, volume INTEGER, positive INTEGER
);
"""


def classify(genres, tags, description, ordered=True):
    positions = {tag.casefold(): index for index, tag in reversed(list(enumerate(tags)))}
    copy = (description or "").casefold()[:4000]
    labels = {
        name: 6 + max([0, *(5 - positions.get(tag, 99) for tag in BROAD_SIGNALS.get(name, ()))])
        for name in BROAD if name in genres
    }
    for name, signals in BROAD_SIGNALS.items():
        leading = [positions[tag] for tag in signals if tag in positions and positions[tag] < 5]
        if leading and ordered:
            labels[name] = max(labels.get(name, 0), 9 - min(leading))
    for name, signals in TAGS.items():
        ranks = sorted(positions[tag] for tag in signals if tag in positions)
        if not ranks:
            if (name in {"Cooking", "Farming"} and "Simulation" in genres and DESCRIPTION[name].search(copy)):
                labels[name] = 5
            continue
        best = ranks[0]
        lead = (7 if best < 3 else 6 if best < 5 else 4 if best < 9 else 1) if ordered else 3
        corroboration = min(2, len(ranks) - 1)
        explicit = (lead + corroboration < 6 or name == "Horror") and name in DESCRIPTION and DESCRIPTION[name].search(copy)
        score = lead + corroboration + (3 if explicit else 0)
        if name == "Horror" and name not in labels:
            # A mood tag in another game's tail is weak evidence. An explicit
            # horror premise or a leading horror subgenre can establish a hybrid.
            primary_horror = ordered and best < 5 and (
                best < 2 or any(positions.get(tag, 99) < 5 for tag in signals[1:])
                or (best < 4 and len(ranks) > 1)
            )
            if not (primary_horror or (explicit and (best < 12 or not ordered))):
                continue
            if (positions.get("cooking", 99) < 5 or positions.get("farming sim", 99) < 5) and not (
                explicit or any(positions.get(tag, 99) < 5 for tag in signals[1:])
            ):
                continue
        if score >= 6 or (name in MECHANICS and score >= 5):
            labels[name] = max(score, labels.get(name, 0))
    return labels


def build(db, metadata_schema="main"):
    version = hashlib.sha256(b"".join(p.read_bytes().replace(b"\r\n", b"\n")
                                      for p in (Path(__file__), FACETS))).hexdigest()[:16]
    if db.execute("SELECT 1 FROM sqlite_schema WHERE name='discovery_genre_cards'").fetchone() and db.execute(
        "SELECT 1 FROM discovery_genre_cards WHERE version = ? LIMIT 1", (version,)
    ).fetchone():
        return
    db.executescript(SCHEMA)
    rows = db.execute(f"""
        SELECT d.appid, d.genres, m.tags, substr(m.description, 1, 4000), m.header_image, d.position,
               m.release_date, m.positive + m.negative, m.positive
        FROM discovery_titles d JOIN {metadata_schema}.game_metadata m USING (appid)
        ORDER BY d.appid
    """)
    counts = Counter()
    covers = {name: [] for name in CLASSES}
    with db:
        db.execute("DELETE FROM discovery_genre_members")
        db.execute("DELETE FROM discovery_genre_cards")
        columns = {row[1] for row in db.execute("PRAGMA table_info(discovery_genre_members)")}
        for field in ("released", "signals", "volume", "positive"):
            if field not in columns:
                db.execute(f"ALTER TABLE discovery_genre_members ADD COLUMN {field} INTEGER")
        def members():
            for appid, raw_genres, raw_tags, description, image, position, released, volume, positive in rows:
                tags = json.loads(raw_tags)
                labels = classify(json.loads(raw_genres), tags, description)
                counts.update(labels.keys())
                for name, score in labels.items():
                    candidate = (score, -position, appid)
                    if image:
                        pool = covers[name]
                        if len(pool) < len(FEATURED):
                            heapq.heappush(pool, candidate)
                        elif candidate > pool[0]:
                            heapq.heapreplace(pool, candidate)
                yield (appid, sum(BITS[name] for name in labels), release_key(released),
                       signals(tags, labels), volume, positive)
        db.executemany("INSERT INTO discovery_genre_members VALUES (?, ?, ?, ?, ?, ?)", members())
        used = set()
        cards = []
        for name in CLASSES:
            if not counts[name]:
                continue
            featured = FEATURED.index(name) + 1 if name in FEATURED else None
            pool = [appid for _, _, appid in sorted(covers[name], reverse=True)]
            cover = next((appid for appid in pool if not featured or appid not in used), pool[0] if pool else None)
            if featured:
                used.add(cover)
            kind = "Genre" if name in BROAD else "Mechanic" if name in MECHANICS else "Subgenre"
            cards.append((name, kind, BITS[name], counts[name], cover, featured, version))
        db.executemany("INSERT INTO discovery_genre_cards VALUES (?, ?, ?, ?, ?, ?, ?)", cards)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("--metadata", type=Path)
    args = parser.parse_args()
    with closing(sqlite3.connect(args.database.resolve().as_uri() + "?mode=rw", uri=True)) as connection:
        if args.metadata:
            connection.execute("ATTACH DATABASE ? AS approved", (args.metadata.resolve().as_uri() + "?mode=ro",))
        build(connection, "approved" if args.metadata else "main")
        if args.metadata:
            connection.execute("DETACH DATABASE approved")
        connection.execute("PRAGMA page_size = 8192")
        connection.execute("VACUUM")
