import assert from "node:assert/strict";
import test from "node:test";
import { openReleaseDatabase } from "../web/release-database.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";
import worker from "../web/worker.mjs";

test("combined preferences and year filters preserve eligibility and stable pages", async t => {
  const db = await openReleaseDatabase(false, process.env.LOWSPEC_RELEASE_DIR);
  t.after(() => db.close());
  const env = { READ_ONLY: true, DB: sqliteBinding(() => db) };
  const get = async (suffix, status = 200) => {
    const response = await worker.fetch(new Request("https://test/api/games?browse=1&" + suffix), env);
    assert.equal(response.status, status);
    return response.json();
  };
  for (const invalid of ["sort=unknown", "prefer=invalid", "fromYear=20", "fromYear=2019&toYear=2015", "genre=RPG&genre=Nope"]) {
    await get(invalid, 400);
  }
  const base = "genre=Crafting&genre=Sandbox&budget=free&fromYear=2020&toYear=2022";
  const eligible = db.prepare(`SELECT d.appid FROM discovery_titles d JOIN discovery_genre_members m USING(appid)
    WHERE price_cents=0 AND released BETWEEN 20200101 AND 20221231
    AND EXISTS (SELECT 1 FROM discovery_genre_cards WHERE genre IN ('Crafting','Sandbox') AND m.mask & bit)`).all();
  assert.ok(eligible.length > 24);
  for (const sort of ["popular", "newest", "rated", "gems", "best"]) {
    const query = base + "&prefer=Loot&prefer=RPG&sort=" + sort;
    const first = await get(query);
    assert.equal(first.shown, eligible.length);
    const ids = first.items.map(g => g.appid);
    for (let page = 2; page <= first.pages; page++) {
      ids.push(...(await get(query + "&page=" + page)).items.map(g => g.appid));
    }
    assert.deepEqual(ids.toSorted((a,b) => a-b), eligible.map(g => g.appid).sort((a,b) => a-b));
    assert.deepEqual(first, await get(base + "&prefer=RPG,Loot,RPG&sort=" + sort));
  }
  const exact = await get("title=413150&sort=popular&prefer=CRPG");
  assert.equal(exact.items[0].appid, 413150);
  assert.equal((await get("title=413150&fromYear=2020")).total, 0);

  // Normalized title search handles trademark symbols, curly apostrophes, hyphens, diacritics, Roman numerals, and aliases
  const normalizedChecks = [
    ["batman arkham", 208650],
    ["marvel's spiderman", 1817070],
    ["spiderman", 1817070],
    ["god of war", 1593500],
    ["god of war ragnarok", 2322010],
    ["the sims 4", 1222670],
    ["dark souls 3", 374320],
    ["rainbow six siege", 359550],
    ["gta 5", 271590],
    ["rdr2", 1174180],
  ];
  for (const [q, expectedId] of normalizedChecks) {
    const res = await get(`title=${encodeURIComponent(q)}`);
    assert.ok(res.items.some(g => g.appid === expectedId), `Expected "${q}" to match AppID ${expectedId}`);
  }

  // Typo-tolerant fuzzy fallback and live autocomplete suggestions
  const fuzzyChecks = [
    ["spidreman", 1817070],
    ["batamn arkhm", 208650],
    ["eldern ring", 1245620],
    ["cyberpuk", 1091500],
    ["witchre 3", 292030],
  ];
  for (const [q, expectedId] of fuzzyChecks) {
    const res = await get(`title=${encodeURIComponent(q)}`);
    assert.ok(res.items.some(g => g.appid === expectedId), `Expected fuzzy "${q}" to match AppID ${expectedId}`);
    const sug = await worker.fetch(new Request(`https://test/api/games?suggest=1&title=${encodeURIComponent(q)}`), env).then(r => r.json());
    assert.ok(sug.items.some(g => g.appid === expectedId), `Expected suggest "${q}" to include AppID ${expectedId}`);
  }
});
