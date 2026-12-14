// Development matrix. Keep offline alternatives outside the serving implementation.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { verifyBundle, frontendDigest } from "../release-bundle.mjs";
import { openReleaseDatabase } from "../../web/release-database.mjs";
import { ASSESSED_TYPES, assessmentFor } from "../../prototype/performance/assessment.mjs";
import { presentProfile, searchParams } from "../../web/catalogue.mjs";
import { sqliteBinding } from "../../web/sqlite-binding.mjs";
import worker from "../../web/worker.mjs";

const source = (await readFile(new URL("cases.json", import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const cases = JSON.parse(source);
const bundle = await verifyBundle();
const db = await openReleaseDatabase();
const env = { DB: sqliteBinding(() => db), READ_ONLY: true };
const rows = sql => db.prepare(sql).all();
const row = sql => db.prepare(sql).get();
const evidence = name => new URL("../../docs/reliability/evidence/" + name + ".json", import.meta.url);
const pretty = value => JSON.stringify(value, null, 2) + "\n";

function catalogue() {
  const stats = row(`
    SELECT count(*) AS titles, count(DISTINCT d.position) AS distinctPositions,
      count(t.source_id) AS windowsMinimum, count(t.cpu) AS cpuPresent,
      count(t.gpu) AS gpuPresent, count(t.ram_mib) AS ramPresent,
      sum(t.cpu IS NOT NULL AND t.gpu IS NOT NULL AND t.ram_mib IS NOT NULL) AS allPresent,
      sum(t.gpu_vram_condition=1) AS memoryCondition, sum(t.extra_hardware_conditions=1) AS extraConditions,
      sum(positive IS NULL OR negative IS NULL) AS reviewsMissing, sum(positive+negative=0) AS zeroReviews
    FROM titles t JOIN discovery_titles d USING(appid) JOIN game_cards USING(appid)
    WHERE trim(t.name) <> ''`);
  assert.equal(stats.titles, bundle.games);
  assert.equal(stats.distinctPositions, bundle.games);
  const order = row(`SELECT count(*) AS mismatches FROM (
    SELECT position, row_number() OVER (
      ORDER BY (coalesce(positive,0)+30.0)/(coalesce(positive,0)+coalesce(negative,0)+50) DESC,
        coalesce(positive,0)+coalesce(negative,0) DESC, appid
    ) AS reconstructed FROM discovery_titles JOIN game_cards USING(appid)
  ) WHERE reconstructed <> position`);
  // SQLite returns null-prototype records. Preserve strict comparison with JSON objects.
  const bySource = rows("SELECT source_id, count(*) AS n FROM titles GROUP BY source_id ORDER BY source_id");
  const collections = row("SELECT count(*) AS genres, (SELECT count(*) FROM discovery_genre_members) AS classified FROM discovery_genre_cards");
  return { ...stats, order: { ...order }, bySource: bySource.map(item => ({ ...item })), collections: { ...collections } };
}

function profileGroups(profile, groups, keepTypes) {
  const { id, ...hardware } = profile;
  const config = searchParams(new URLSearchParams({ ...hardware, modernDirectX: Number(cases.modernDirectX) }), {});
  const { cpu, gpu, ram } = config;
  // Group tallies assume no served observation overrides. Stop if that changes.
  assert.equal(db.prepare("SELECT count(*) AS n FROM measurements WHERE cpu=? AND gpu=? AND ram_mib=?")
    .get(cpu, gpu, ram * 1024).n, 0);
  const assess = assessmentFor(config);
  const counts = Object.fromEntries(ASSESSED_TYPES.map(type => [type, 0]));
  let partialPositive = 0, someEvidenceUnknown = 0, partialDecision = 0;
  for (const group of groups) {
    const { type, actionable, tier } = assess(group);
    counts[type] += group.n;
    if (keepTypes) keepTypes.set(group.group_id, type);
    if (type === "unknown" && tier.confidence.assessedComponents) someEvidenceUnknown += group.n;
    if (type !== "unknown" && tier.confidence.incompleteComponents && tier.confidence.assessedComponents) {
      partialDecision += group.n;
      if (actionable || type === "borderline") partialPositive += group.n;
    }
  }
  assert.equal(Object.values(counts).reduce((a,b) => a+b), bundle.games);
  return { id, cpu, gpu, ram, coverage: presentProfile(config).hardwareCoverage,
    counts, partialDecision, partialPositive, someEvidenceUnknown };
}

function top20(ordered) {
  const list = ordered.slice(0, 20);
  const volumes = list.map(item => item.volume);
  const sentiment = list.map(item => item.volume > 0 ? Math.round(100 * item.positive / item.volume) : null);
  return { appids: list.map(item => item.appid), volumes, positivePct: sentiment,
    strict: list.filter(item => item.type !== "borderline").length };
}

async function rankings(types, sample, counts, timings) {
  const reports = [];
  async function page(filters) {
    const params = new URLSearchParams({ cpu: sample.cpu, gpu: sample.gpu, ram: sample.ram,
      modernDirectX: Number(cases.modernDirectX), view: "best", fallback: "0", ...filters });
    const t = performance.now();
    const response = await worker.fetch(new Request("https://lowspec.test/api/games?" + params), env);
    const data = await response.json();
    timings.push(Math.round(performance.now() - t));
    assert.equal(response.status, 200);
    assert.equal(data.view, "best");
    return data;
  }
  const cold = await page({});
  assert.deepEqual(cold.counts, counts);
  assert.deepEqual(await page({}), cold);
  for (const { id, genre, budget } of cases.queries) {
    const actual = await page({ genre, budget });
    const filtered = db.prepare(`
      SELECT d.appid, d.group_id, d.position, c.positive, c.positive+c.negative AS volume
      FROM discovery_titles d JOIN game_cards c USING(appid) JOIN discovery_genre_members m USING(appid)
      JOIN discovery_genre_cards g ON g.genre=? AND (m.mask & g.bit) <> 0
      WHERE ?='any' OR d.price_cents=0 ORDER BY d.position`).all(genre, budget);
    assert.ok(["any", "free"].includes(budget));
    assert.equal(filtered.length, actual.total);
    const eligible = filtered.map(item => ({ ...item, type: types.get(item.group_id) }))
      .filter(item => ["likely", "minimum", "borderline"].includes(item.type));
    assert.equal(eligible.length, actual.shown);
    const lookup = new Map(eligible.map(item => [item.appid, item]));
    const current = actual.items.map(item => {
      const found = lookup.get(item.appid);
      assert.equal(found.type, item.type);
      return found;
    });
    const sentiment = top20(eligible);
    const volume = top20([...eligible].sort((a,b) => (b.volume ?? -1) - (a.volume ?? -1) || a.position - b.position));
    reports.push({ id, filtered: filtered.length, eligible: eligible.length, current: top20(current), sentiment, volume });
  }
  return reports;
}

async function run() {
  assert.equal(new Set(cases.profiles.map(p => p.id)).size, cases.profiles.length);
  const groups = rows(`SELECT g.*, counts.n FROM requirement_groups g JOIN
    (SELECT group_id, count(*) AS n FROM discovery_titles GROUP BY group_id) counts USING(group_id)
    ORDER BY g.group_id`);
  const types = new Map(), timings = [];
  const profiles = cases.profiles.map(profile => profileGroups(profile, groups, profile.id === cases.queryProfile ? types : null));
  const sample = profiles.find(p => p.id === cases.queryProfile);
  const queries = await rankings(types, sample, sample.counts, timings);
  return { report: { version: cases.version, casesSha256LF: createHash("sha256").update(source).digest("hex"),
    ...bundle, frontend: await frontendDigest(), catalogue: catalogue(), groups: groups.length,
    profiles, queryProfile: sample.id, queries, independentGrades: null },
    timing: { version: cases.version, node: process.version, platform: process.platform, profile: sample.id,
      unit: "ms", firstUnfiltered: timings[0], repeatUnfiltered: timings[1], warmQueriesInFixtureOrder: timings.slice(2) } };
}

try {
  const flag = process.argv[2];
  assert.ok([undefined, "--write", "--check"].includes(flag) && process.argv.length <= 3);
  const { report, timing } = await run();
  if (flag === "--check") {
    assert.deepEqual(report, JSON.parse(await readFile(evidence("matrix"), "utf8")));
    console.log("Matrix matches frozen evidence. Fresh timings", timing);
  } else if (flag === "--write") {
    await writeFile(evidence("matrix"), pretty(report));
    await writeFile(evidence("timing"), pretty(timing));
  } else console.log(pretty({ report, timing }));
} finally { db.close(); }
