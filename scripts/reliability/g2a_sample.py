"""Draw a private, prediction-free Protocol C sample from pinned display text."""
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from collections import Counter
from itertools import groupby

from .g2a_private import era, readonly

PRIVATE = Path(".dist/g2a-c")
PUBLIC = Path("docs/reliability/g2a/review")
# topic, component, source, platform, tier, source-only eligibility
M, P, N = "steam-full-market", "pc-game-benchmarks", "nik-davis"
W, LO, HI = "windows", "minimum", "recommended"
STRATA = [
    ("conditional", "ram", M, W, LO, r"(?:memory|ram):[^\n]{0,65}\bif\b[^\n]*(?:graphics|gpu|integrated)"),
    ("shared", "gpu", M, W, LO, r"graphics:[^\n]{0,60}\bshared\b[^\n]*(?:memory|vram)"),
    ("dedicated", "gpu", M, W, LO, r"graphics:[^\n]{0,60}\b\d+\s*gb dedicated"),
    ("feature", "gpu", M, W, LO, r"\bfeature level\s*\d+[_\.]\d"),
    ("isa", "cpu", M, W, LO, r"processor:[^\n]{0,60}\bavx2?\b"),
    ("optional", "ram", M, W, LO, r"memory:\s*\d+\s*gb[^\n]{0,32}recommended"),
    ("family", "cpu", M, W, LO, r"processor:\s*(?:intel )?(?:core )?i[357]\s*(?:at |@ )?\d\.\d\s*ghz"),
    ("clock", "cpu", M, W, LO, r"processor:\s*(?:dual|quad|[246])[- ]core\s+\d\.\d\s*ghz"),
    ("or", "gpu", M, W, LO, r"graphics:[^\n]{0,40}gtx\s*\d+[^\n]{0,20} or [^\n]{0,40}radeon"),
    ("and", "gpu", M, W, LO, r"graphics:[^\n]{0,60}(?:gtx|radeon)[^\n]{0,24} and [^\n]{0,24}(?:gtx|radeon)"),
    ("version", "cpu", M, W, LO, r"(?:processor|notes):[^\n]{0,80}\b(?:edition|version|legacy|patch)\b"),
    ("unlabelled", "ram", N, W, LO, r"^(?![\s\S]*\b(?:ram|memory)\s*:)[\s\S]*\d+\s*(?:mb|gb)\s*ram"),
    ("mac", "ram", N, "mac", LO, r"memory:\s*\d+\s*gb"),
    ("linux", "cpu", N, "linux", HI, r"processor:\s*(?:intel|amd|dual|\d\.)"),
    ("structured", "ram", P, W, HI, r"ram: \d"),
    ("runtime", "gpu", M, W, HI, r"graphics:[^\n]{0,60}(?:directx|dx)\s*1[012][\s\S]*directx:"),
    ("disagreement", "ram", M, W, LO, r"memory:\s*\d+\s*gb"),
    ("gap", "gpu", M, W, LO, r"^(?![\s\S]*(?:graphics|video card|gpu)\s*:)[\s\S]*processor:"),
]
HASH = lambda data: hashlib.sha256(data).hexdigest()


def draw():
    patterns = [re.compile(s[-1], re.I) for s in STRATA]
    candidates = [[] for _ in STRATA]
    with sqlite3.connect(readonly(Path(".dist/g2a-reviewed.sqlite")), uri=True) as db:
        db.execute("ATTACH ? AS metadata", (readonly(Path(".dist/g2a-metadata.sqlite")),))
        years = {k: era(d) for k, d in db.execute("SELECT appid,release_date FROM metadata.game_metadata")}
        rows = db.execute("""SELECT appid,platform,tier,source_id,display_text FROM requirement_text
                           ORDER BY appid,platform,tier,source_id""")
        for (appid, platform, tier), group in groupby(rows, lambda row: row[:3]):
            texts = {s: t for *_, s, t in group}
            if appid in (2650750, 3834260):
                continue
            for i, (topic, field, source, system, level, _) in enumerate(STRATA):
                if (platform, tier) != (system, level):
                    continue
                t = texts.get(source, "")
                if not t or len(t) > 650 or not patterns[i].search(t):
                    continue
                include = [source]
                if topic == "disagreement":
                    sizes = [re.search(r"(?:ram|memory):\s*(\d+)\s*gb", texts.get(s, ""), re.I) for s in [M, P]]
                    if not all(sizes) or sizes[0][1] == sizes[1][1]:
                        continue
                    include.append(P)
                if topic == "gap":
                    if not re.search(r"GPU: .+", texts.get(P, "")):
                        continue
                    include.append(P)
                rank = HASH(f"LowSpec-C-20261217/{appid}".encode())
                candidates[i].append((rank, appid, include))
        seen, rows, keys, manifest = set(), [], [], []
        for i, (topic, field, source, platform, tier, _) in enumerate(STRATA):
            pool = sorted(a for a in candidates[i] if a[1] not in seen)
            if not pool:
                manifest.append(dict(topic=topic, eligible=0))
                continue
            _, appid, include = pool[0]
            seen.add(appid)
            key = f"C{i+1:02}"
            sources = []
            for s in include:
                version, text, raw = db.execute("""SELECT revision,display_text,original_text FROM requirement_text
                        JOIN sources ON id=source_id WHERE appid=? AND platform=? AND tier=? AND source_id=?""",
                                              (appid, platform, tier, s)).fetchone()
                sources.append(dict(source=s, version=version, text=text, originalHash=HASH(raw.encode())))
            rows.append(dict(id=key, field=field, platform=platform, tier=tier, sources=sources))
            keys.append([key, appid])
            manifest.append(dict(id=key, topic=topic, field=field, era=years.get(appid, "unknown"),
                                 platform=platform, tier=tier, sources=include, eligible=len(pool)))
    PRIVATE.mkdir(exist_ok=True, parents=True)
    PUBLIC.mkdir(exist_ok=True, parents=True)
    for name, data in [("key", keys), ("sample", rows)]:
        with (PRIVATE / (name+".json")).open("x", encoding="utf8", newline="\n") as dest:
            json.dump(data, dest, ensure_ascii=False, indent=2)
    packet = dict(sha256=HASH((PRIVATE / "sample.json").read_bytes()), units=len(rows), strata=manifest)
    with (PUBLIC / "sample.json").open("x", encoding="utf8", newline="\n") as dest:
        json.dump(packet, dest, indent=2)
    print(len(rows), Counter(r.get("era") for r in manifest), [r["topic"] for r in manifest if not r["eligible"]])


if __name__ == "__main__":
    draw()
