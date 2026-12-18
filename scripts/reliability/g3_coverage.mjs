// Compare complete pages with an exhaustive title-by-title reference, outside ranking SQL.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { openReleaseDatabase } from "../../web/release-database.mjs";
import { sqliteBinding } from "../../web/sqlite-binding.mjs";
import { searchCatalogue, browseCatalogue } from "../../web/full-discovery.mjs";
import { searchParams } from "../../web/catalogue.mjs";
import { assessmentFor } from "../../prototype/performance/assessment.mjs";
import cases from "./cases.json" with { type: "json" };

const db = await openReleaseDatabase(true, process.env.LOWSPEC_RELEASE_DIR);
const binding = sqliteBinding(() => db);
const rows = db.prepare(`SELECT d.appid,d.group_id,d.position,i.mask,i.released,i.positive,i.volume
  FROM discovery_titles d JOIN discovery_genre_members i USING(appid)
  JOIN game_cards g USING(appid) WHERE i.positive IS g.positive AND i.volume IS g.positive+g.negative`).all();
assert.equal(rows.length, 154152);
const dates = new Map();
for (const { payload } of db.prepare("SELECT payload FROM game_detail_batches").iterate()) {
  for (const [id, fields] of Object.entries(JSON.parse(gunzipSync(payload)))) {
    const d = new Date(fields[2] + " UTC");
    dates.set(+id, d.getUTCFullYear()*10000 + (d.getUTCMonth()+1)*100 + d.getUTCDate());
  }
}
for (const row of rows) assert.equal(row.released, dates.get(row.appid));
const groups = db.prepare("SELECT * FROM requirement_groups").all();
const bits = new Map(db.prepare("SELECT genre,bit FROM discovery_genre_cards").all().map(r => [r.genre,r.bit]));
const info = { revision: db.prepare("SELECT revision FROM catalogue").get().revision, genres: [...bits.keys()] };
const report = { snapshot: info.revision, checkedDatesAndReviews: rows.length, checks: [] };
const digest = ids => createHash("sha256").update(JSON.stringify(ids)).digest("hex");
const rating = r => r.volume ? (r.positive+30)/(r.volume+50) : -1;
const key = { popular: r => r.volume ?? -1, rated: rating, newest: r => r.released,
  gems: r => rating(r) - .12*Math.max(0,Math.log10(1+(r.volume ?? 0))-2) };
async function check(id, config, grades, size) {
  const { genre, sort, fromYear, view } = config;
  const bit = bits.get(genre);
  const reference = rows.filter(r => {
    if (bit && !(BigInt(r.mask) & BigInt(bit))) return false;
    if (fromYear && dates.get(r.appid) < fromYear*10000) return false;
    return view === "all" || ["minimum","likely","borderline"].includes(grades.get(r.group_id));
  });
  if (key[sort]) reference.sort((a,b) => key[sort](b)-key[sort](a) || a.position-b.position);
  const expected = new Map(reference.map(row => [row.appid, row.group_id]));
  const seen = [];
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const result = grades ? await searchCatalogue(binding, info, { ...config, page }, bit, size)
      : await browseCatalogue(binding, { ...config, page }, bit, size);
    assert.equal(result.shown, reference.length);
    assert.equal(result.page, page);
    pages = result.pages;
    for (const game of result.items) {
      if (grades) assert.equal(game.type, grades.get(expected.get(game.appid)));
      assert.ok(expected.delete(game.appid), "missing or duplicate ID");
      if (key[sort]) assert.equal(game.appid, reference[seen.length].appid);
      seen.push(game.appid);
    }
  }
  assert.equal(expected.size, 0);
  report.checks.push({ id, view, genre, sort, fromYear, size, pages, n: seen.length, sha256: digest(seen), first: seen.slice(0,5) });
}

const base = { ranked: true, view: "all", genre: "", budget: "any", title: "", sort: "newest", prefer: [] };
await check("browse", base, null, 10000);
for (const id of ["xe16", "C001", "C002"]) {
  const input = id === "xe16" ? cases.profiles.find(p => p.id === id)
    : JSON.parse(readFileSync("docs/reliability/g1b/" + id + ".json")).input;
  const config = { ...searchParams(new URLSearchParams({ ...input, modernDirectX: 1, view: "best" }), info), ranked: true };
  assert.equal(db.prepare("SELECT count(*) n FROM measurements WHERE cpu=? AND gpu=? AND ram_mib=?")
    .get(config.cpu, config.gpu, config.ram*1024).n, 0);
  const assess = assessmentFor(config);
  const grades = new Map(groups.map(row => [row.group_id, assess(row).type]));
  if (id === "xe16") {
    for (const [genre, prefer] of [["Sandbox",["Sandbox","RPG","Building"]],
      ["Crafting",["Open World","Exploration","Loot","Crafting","Survival"]]]) {
      await check(id, { ...config, genre, prefer: prefer.sort() }, grades, 24);
    }
  } else if (id === "C001") {
    await check(id, { ...config, prefer: ["Sandbox","RPG","Exploration","Loot","Collectathon"] }, grades, 1000);
  } else {
    await check(id, { ...config, view: "all", sort: "popular" }, grades, 10000);
    for (const sort of ["popular","rated","newest","gems"]) {
      await check(id, { ...config, sort, fromYear: sort === "newest" ? "2020" : "" }, grades, 1000);
    }
    const below = rows.find(row => grades.get(row.group_id) === "below");
    const result = await searchCatalogue(binding, info, { ...config, view: "all", title: String(below.appid) });
    assert.equal(result.items[0].appid, below.appid);
    assert.equal(result.items[0].type, "below");
    report.exactFailure = below.appid;
  }
}
console.log(JSON.stringify(report,null,2));
