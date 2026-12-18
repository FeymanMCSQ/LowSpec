// Reconstruct G0 Best membership from the verified release, independent of labels.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { sqliteBinding } from "../../web/sqlite-binding.mjs";
import cases from "./cases.json" with { type: "json" };
import matrix from "../../docs/reliability/evidence/matrix.json" with { type: "json" };

const { verifyBundle } = await import(pathToFileURL(resolve(process.argv[2], "scripts/release-bundle.mjs")));
const { openReleaseDatabase } = await import(pathToFileURL(resolve(process.argv[2], "web/release-database.mjs")));
const { searchParams } = await import(pathToFileURL(resolve(process.argv[2], "web/catalogue.mjs")));
const { searchCatalogue } = await import(pathToFileURL(resolve(process.argv[2], "web/full-discovery.mjs")));
const bundle = await verifyBundle();
assert.equal(bundle.snapshot, matrix.snapshot);
assert.equal(bundle.bundle, matrix.bundle);
assert.equal(cases.queryProfile, matrix.queryProfile);
const db = await openReleaseDatabase(true);
try {
  const binding = sqliteBinding(() => db);
  const { cpu, gpu, ram } = cases.profiles.find(p => p.id === cases.queryProfile);
  const genres = new Map(db.prepare("SELECT genre, bit FROM discovery_genre_cards").all().map(c => [c.genre, c.bit]));
  const info = { revision: bundle.snapshot, genres: [...genres.keys()] };
  const pools = {};
  for (const { id, genre, budget } of cases.queries) {
    const query = new URLSearchParams({ cpu, gpu, ram, genre, budget,
      modernDirectX: Number(cases.modernDirectX), view: "best", fallback: 0 });
    const result = await searchCatalogue(binding, info, searchParams(query, info), genres.get(genre), bundle.games);
    const frozen = matrix.queries.find(q => q.id === id);
    assert.equal(result.total, frozen.filtered);
    assert.equal(result.shown, frozen.eligible);
    const ids = result.items.map(item => item.appid);
    assert.equal(new Set(ids).size, frozen.eligible);
    assert.deepEqual(ids.slice(0, 20), frozen.current.appids);
    pools[id] = ids.sort((a, b) => a - b);
  }
  // Counts and top results alone cannot detect a substitution deeper in the pool.
  const membership = createHash("sha256").update(JSON.stringify(pools)).digest("hex");
  assert.equal(membership, "1b9985603980c448aec9b66ca6f324f688ea3a4c3bfae60f63ff63d8a6007e32");

  // Read only the approved date slot. gameDetails can fetch descriptions online.
  const details = db.prepare(`SELECT b.payload FROM game_cards c
    JOIN game_detail_batches b ON b.id=c.detail_batch WHERE c.appid=?`);
  const horrorDates = {};
  for (const appid of pools.scare) {
    horrorDates[appid] = JSON.parse(gunzipSync(details.get(appid).payload))[appid][2];
  }
  console.log(JSON.stringify({ pools, horrorDates }));
} finally {
  db.close();
}
