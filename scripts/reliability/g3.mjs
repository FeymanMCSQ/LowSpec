// Protocol E development pool. Run with Node 24 from the repository root.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { assessmentFor, ASSESSED_TYPES } from "../../prototype/performance/assessment.mjs";
import { sqliteBinding } from "../../web/sqlite-binding.mjs";
import { searchCatalogue } from "../../web/full-discovery.mjs";
import { searchParams } from "../../web/catalogue.mjs";
import worker from "../../web/worker.mjs";
import cases from "./cases.json" with { type: "json" };
import history from "../../docs/reliability/evidence/matrix.json" with { type: "json" };

const hash = x => createHash("sha256").update(JSON.stringify(x)).digest("hex");
const db = new DatabaseSync(process.env.G3_DB || "web/releases/catalogue.sqlite", { readOnly: true });
const env = { DB: sqliteBinding(() => db), READ_ONLY: true };
const sample = cases.profiles.find(p => p.id === cases.queryProfile);
const assess = assessmentFor({ ...sample, modernDirectX: true });
const preferences = { build: "Sandbox,RPG,Building", craft: "Open World,Exploration,Loot,Crafting,Survival" };
const queries = {};
const strata = {};
const blind = [];
for (const [id, prefer] of Object.entries(preferences)) {
  const { genre, request } = cases.queries.find(q => q.id === id);
  const rows = db.prepare(`SELECT d.appid, d.position, r.*, c.positive, c.positive+c.negative AS volume
    FROM discovery_titles d JOIN requirement_groups r USING(group_id) JOIN game_cards c USING(appid)
    JOIN discovery_genre_members m USING(appid) JOIN discovery_genre_cards g ON g.genre=? AND (m.mask & g.bit) <> 0
    ORDER BY d.position`).all(genre);
  const old = history.queries.find(q => q.id === id);
  assert.equal(rows.length, old.filtered);
  const pool = [];
  for (const row of rows) {
    const { type, tier, actionable } = assess(row);
    if (!actionable && type !== "borderline") continue;
    const band = tier.suitability?.central ?? 1;
    const rank = 10 * ASSESSED_TYPES.indexOf(type) + (band >= 1.25 ? 0 : band >= 1 ? 1 : 2)
      + tier.confidence.incompleteComponents * 2;
    const volume = row.volume ?? 0;
    const blend = ((row.positive ?? 0) + 30) / (volume + 50) + .06 * Math.log10(1 + volume);
    pool.push({ appid: row.appid, rank, volume, blend });
  }
  const get = async (sort, interests = "") => {
    const params = new URLSearchParams({ ...sample, modernDirectX: 1, genre, prefer: interests, view: "best", sort });
    const response = await worker.fetch(new Request("https://test/api/games?" + params), env);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.shown, pool.length);
    return data.items.slice(0, 20).map(row => row.appid);
  };
  const ids = rows => rows.slice(0, 20).map(row => row.appid);
  const methods = {
    g0: old.current.appids,
    prior: ids(pool.toSorted((a,b) => a.rank - b.rank)),
    sentiment: ids(pool),
    volume: ids(pool.toSorted((a,b) => b.volume - a.volume)),
    blend: ids(pool.toSorted((a,b) => b.blend - a.blend)),
    best: await get("best", prefer),
  };
  assert.deepEqual(await get("popular"), methods.volume);
  const index = new Map(pool.map(row => [row.appid, row]));
  const controls = [pool.find(r => r.volume > 0 && r.volume < 10), pool.toSorted((a,b) => b.volume-a.volume)
    .find(r => r.rank >= 30 && !methods.best.includes(r.appid))].map(r => r.appid);
  const union = new Set([...Object.values(methods).flat(), ...controls]);
  // Within-tier sensitivity uses only already judged IDs. Unjudged games
  // outside that union have no implied label.
  const info = { revision: history.snapshot, genres: [genre] };
  const params = new URLSearchParams({ ...sample, modernDirectX: 1, genre, prefer, view: "best" });
  const bit = db.prepare("SELECT bit FROM discovery_genre_cards WHERE genre=?").get(genre).bit;
  const full = await searchCatalogue(env.DB, info, { ...searchParams(params, info), ranked: true }, bit, pool.length);
  const ordered = full.items.map(game => game.appid);
  assert.deepEqual(ordered.slice(0,20), methods.best);
  assert.deepEqual(new Set(ordered), new Set(index.keys()));
  strata[id] = {};
  for (const [type, members] of Object.entries(Object.groupBy(full.items.filter(g => union.has(g.appid)), g => g.type))) {
    const keep = new Set(members.map(r => r.appid));
    const within = list => list.filter(r => keep.has(r.appid)).map(r => r.appid);
    strata[id][type] = {
      n: keep.size, prior: within(pool.toSorted((a,b) => a.rank-b.rank)), best: within(members),
      volume: within(pool.toSorted((a,b) => b.volume-a.volume)),
    };
  }
  for (const appid of union) blind.push({ id, request, appid });
  queries[id] = { prefer, filtered: rows.length, eligible: pool.length, eligibleSHA256: hash(pool.map(r => r.appid)),
    outsidePool: [...union].filter(appid => !index.has(appid)), controls, methods,
    actionable: [...union].filter(appid => index.get(appid)?.rank < 30) };
}
blind.sort((a,b) => hash(a).localeCompare(hash(b)));
const evidence = { snapshot: history.snapshot, profile: sample.id, blindSHA256: hash(blind), queries };
if (process.argv.includes("--pool")) {
  writeFileSync(".dist/g3-blind.json", JSON.stringify(blind));
  writeFileSync(".dist/g3-orders.json", JSON.stringify(evidence, null, 2) + "\n");
} else {
  assert.deepEqual(evidence, JSON.parse(readFileSync("docs/reliability/g3/orders.json")));
  if (process.argv.includes("--tiers")) writeFileSync(".dist/g3-tiers.json", JSON.stringify(strata));
}
console.log(blind.length, "pooled cases", evidence.blindSHA256);
