import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { componentMessage } from "../prototype/public/evidence.mjs";
import { collectGameCsv, collectGameJson, formatDiscordCatalogue, formatDiscordGame } from "../prototype/public/exports.mjs";
import { compatibilityReason, componentStatuses, unknownCardSummary, verdictLabel } from "../prototype/public/verdict.mjs";
import { openReleaseDatabase } from "../web/release-database.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";
import worker from "../web/worker.mjs";
import { parseCsv } from "./helpers/csv.mjs";

function syntheticCatalogue(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of ["schema.sql", "full-discovery.sql"]) {
    db.exec(readFileSync(new URL(`../web/${file}`, import.meta.url), "utf8"));
  }
  db.exec(`INSERT INTO catalogue VALUES (1, 'g4-fixture', 'cleared', '["RPG","Puzzle"]');
    INSERT INTO requirement_groups VALUES (1, NULL, NULL, NULL, NULL, NULL, NULL, 0);
    CREATE TABLE game_cards (appid INTEGER PRIMARY KEY, header_image TEXT, positive INTEGER, negative INTEGER, tags TEXT);`);
  const title = db.prepare("INSERT INTO titles VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL)");
  const discovery = db.prepare("INSERT INTO discovery_titles VALUES (?, 1, ?, ?, ?, ?)");
  const metadata = db.prepare("INSERT INTO game_cards VALUES (?, NULL, 95, 5, '[\"Adventure\"]')");
  db.exec("BEGIN");
  for (let id = 1; id <= 1012; id++) {
    const name = id === 1 ? '=HYPERLINK("https://evil.test","Formula Game")' : `Fixture Game ${id}`;
    const price = id <= 1004 ? 0 : 1499;
    const genres = id <= 1004 ? '["RPG"]' : '["Puzzle"]';
    title.run(id, name, price, genres);
    discovery.run(id, id, name.toLowerCase(), price, genres);
    metadata.run(id);
  }
  db.exec("COMMIT");
  const env = { READ_ONLY: true, DB: sqliteBinding(() => db) };
  const fetcher = (path) => worker.fetch(new Request(`https://lowspec.test${path}`), env, { waitUntil() {} });
  return { fetcher };
}

test("JSON and CSV exports agree across multi-batch boundaries and honour cancellation and snapshot checks", async (t) => {
  const { fetcher } = syntheticCatalogue(t);
  const query = new URLSearchParams({
    cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: "16", modernDirectX: "1",
    genre: "RPG", budget: "free", view: "unknown", fallback: "0",
  });
  const firstPage = await (await fetcher(`/api/games?${query}`)).json();
  assert.equal(firstPage.shown, 1004);

  const progress = [];
  const [csvOut, jsonOut] = await Promise.all([
    collectGameCsv(query, { fetcher, expectedRows: 1004 }),
    collectGameJson(query, { fetcher, expectedRows: 1004, onProgress: (...pair) => progress.push(pair) }),
  ]);
  assert.deepEqual(progress, [[1000, 1004], [1004, 1004]]);

  const csvRows = parseCsv(csvOut.parts.join(""));
  const col = (name) => csvRows[0].indexOf(name);
  assert.equal(csvRows.length, 1005);
  assert.equal(jsonOut.payload.format, "lowspec-games-export-v1");
  assert.equal(jsonOut.payload.total_rows, 1004);
  assert.equal(jsonOut.payload.games.length, 1004);
  assert.deepEqual(
    jsonOut.payload.games.map((g) => String(g.appid)),
    csvRows.slice(1).map((row) => row[col("appid")]),
  );
  assert.deepEqual(
    jsonOut.payload.games.map((g) => g.verdict_label),
    csvRows.slice(1).map((row) => row[col("verdict_label")]),
  );
  assert.ok(jsonOut.payload.games.every((g) => g.verdict_label === "Compatibility unassessed"));
  // CSV neutralises spreadsheet formulas while JSON retains the exact literal string.
  assert.equal(csvRows[1][col("name")], `'=HYPERLINK("https://evil.test","Formula Game")`);
  assert.equal(jsonOut.payload.games[0].name, '=HYPERLINK("https://evil.test","Formula Game")');
  // Privacy: never leak private publisher text fields in exports.
  assert.equal("publisherMinimum" in jsonOut.payload.games[0], false);
  assert.equal("unresolvedFields" in jsonOut.payload.games[0], false);

  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(collectGameJson(query, {
    signal: controller.signal,
    fetcher: (path) => { calls++; return fetcher(path); },
    onProgress: () => controller.abort(),
  }), { name: "AbortError" });
  assert.equal(calls, 1);

  await assert.rejects(collectGameJson(query, {
    fetcher: async (path) => {
      const response = await fetcher(path);
      if (new URL(path, "https://lowspec.test").searchParams.get("page") === "2") {
        response.headers.set("X-Catalogue-Snapshot", "drifted-snapshot");
      }
      return response;
    },
  }), /results changed/);
});

test("cards, detail, Discord copy, CSV and JSON agree on approved release for filtered queries and known failures", async (t) => {
  const db = await openReleaseDatabase(true, process.env.LOWSPEC_RELEASE_DIR);
  t.after(() => db.close());
  const env = { READ_ONLY: true, DB: sqliteBinding(() => db) };
  const fetcher = (path) => worker.fetch(new Request(`https://lowspec.test${path}`), env, { waitUntil() {} });

  const query = new URLSearchParams({
    cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: "16", modernDirectX: "1",
    genre: "Sandbox", prefer: "RPG,Building", fromYear: "2023", toYear: "2024", sort: "best", view: "best", fallback: "0",
  });
  const page1 = await (await fetcher(`/api/games?${query}`)).json();
  assert.ok(page1.shown > 24 && page1.pages >= 2, "Expected multi-page filtered Sandbox+2023-2024 set");
  assert.equal(page1.view, "best");
  assert.ok(page1.items.every((g) => g.actionable || g.type === "borderline"));

  // Gather exhaustive pages via regular JSON pagination.
  const exhaustiveIds = [...page1.items.map((g) => g.appid)];
  for (let p = 2; p <= page1.pages; p++) {
    const next = new URLSearchParams(query);
    next.set("page", String(p));
    exhaustiveIds.push(...(await (await fetcher(`/api/games?${next}`)).json()).items.map((g) => g.appid));
  }
  assert.equal(exhaustiveIds.length, page1.shown);

  const [csvOut, jsonOut] = await Promise.all([
    collectGameCsv(query, { fetcher, expectedRows: page1.shown }),
    collectGameJson(query, { fetcher, expectedRows: page1.shown }),
  ]);
  const csvRows = parseCsv(csvOut.parts.join(""));
  const col = (name) => csvRows[0].indexOf(name);
  assert.deepEqual(csvRows.slice(1).map((r) => Number(r[col("appid")])), exhaustiveIds);
  assert.deepEqual(jsonOut.payload.games.map((g) => g.appid), exhaustiveIds);

  // Check first 5 games agree across card API, detail API, CSV, JSON, and Discord copy.
  const discordList = formatDiscordCatalogue(page1, {
    genre: "Sandbox", budget: "any", prefer: "RPG,Building", fromYear: "2023", toYear: "2024", sort: "best",
  });
  assert.ok(discordList.length <= 2000);
  assert.ok(discordList.includes("Intel Core i5-1240P"));
  assert.ok(discordList.includes("Prefer: RPG, Building"));
  assert.ok(discordList.includes("not FPS guarantees"));

  for (let i = 0; i < 5; i++) {
    const cardItem = page1.items[i];
    const detail = await (await fetcher(`/api/game?appid=${cardItem.appid}&cpu=${encodeURIComponent(query.get("cpu"))}&gpu=${encodeURIComponent(query.get("gpu"))}&ram=16&modernDirectX=1`)).json();
    const label = verdictLabel(cardItem);
    assert.equal(verdictLabel(detail), label);
    assert.equal(csvRows[i + 1][col("verdict_label")], label);
    assert.equal(jsonOut.payload.games[i].verdict_label, label);
    assert.equal(csvRows[i + 1][col("compatibility")], cardItem.type);
    assert.equal(jsonOut.payload.games[i].compatibility, cardItem.type);
    assert.ok(discordList.includes(label));

    const detailDiscord = formatDiscordGame(detail, [
      `CPU: ${componentMessage(detail.tier?.components?.cpu)}`,
      `Graphics: ${componentMessage(detail.tier?.components?.gpu)}`,
      `Memory: ${componentMessage(detail.tier?.components?.ram)}`,
    ]);
    assert.ok(detailDiscord.length <= 2000);
    assert.ok(detailDiscord.includes(`Verdict: **${label}**`));
    assert.ok(detailDiscord.includes(`Reason: ${compatibilityReason(detail)}`));
  }

  // Known failure (AppID 4000 on 2 GiB RAM) stays searchable in all view and is never labelled recommended.
  const lowRam = new URLSearchParams({
    cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: "2", modernDirectX: "1",
    title: "4000", view: "all", fallback: "0",
  });
  const gmodPage = await (await fetcher(`/api/games?${lowRam}`)).json();
  assert.equal(gmodPage.items[0].appid, 4000);
  assert.equal(gmodPage.items[0].type, "below");
  assert.equal(verdictLabel(gmodPage.items[0]), "Known incompatibility");
  const gmodDiscord = formatDiscordCatalogue(gmodPage, { budget: "any" }, { titleQuery: "4000" });
  assert.ok(gmodDiscord.includes("All evidence (includes uncertain & incompatible)"));
  assert.ok(gmodDiscord.includes("Known incompatibility"));
});

test("verdict labels, reasons and component messages cover all G2a/G2b states without misleading phrasing", () => {
  assert.equal(verdictLabel({ type: "unknown", tier: { confidence: { level: "unassessed" } } }), "Compatibility unassessed");
  assert.equal(verdictLabel({ type: "unknown", tier: { confidence: { level: "limited" } } }), "Compatibility uncertain");
  assert.equal(verdictLabel({ type: "below", tier: { confidence: { level: "documented" } } }), "Known incompatibility");
  assert.equal(verdictLabel({ type: "estimated", tier: { confidence: { level: "estimated" } } }), "Below estimated requirements");
  assert.match(compatibilityReason({
    type: "below",
    tier: { components: { cpu: { state: "below", evidence: "unsupported_instruction_set", required: "AVX2" } } },
  }), /AVX2/);
  assert.match(componentMessage({ state: "below", evidence: "unsupported_instruction_set", required: "AVX2" }), /AVX2/);
  assert.match(componentMessage({ state: "meets", evidence: "listed_opengl_support", required: "4.5" }), /OpenGL 4\.5/);
  assert.match(componentMessage({ state: "unknown", evidence: "unparsed_graphics_clause" }), /Additional graphics wording/);

  // Partial-check card summaries & honest missing-vs-unparsed-vs-data attribution
  const partialUnparsedGpu = {
    type: "unknown",
    tier: {
      confidence: { level: "limited" },
      components: {
        cpu: { state: "meets", evidence: "listed_cores" },
        gpu: { state: "unknown", evidence: "unresolved_alternative" },
        ram: { state: "meets", evidence: "listed_ram" },
      },
    },
  };
  assert.equal(unknownCardSummary(partialUnparsedGpu), "✓ CPU · ✓ RAM · ? GPU spec not recognised");
  assert.doesNotMatch(unknownCardSummary(partialUnparsedGpu), /Steam/);
  assert.match(compatibilityReason(partialUnparsedGpu), /processor and memory meet.*couldn't automatically read the graphics/i);

  const lethalCompanyShape = {
    type: "unknown",
    tier: {
      confidence: { level: "unassessed" },
      components: {
        cpu: { state: "unknown", evidence: "unassessed_clock_threshold" },
        gpu: { state: "unknown", evidence: "unresolved_alternative" },
        ram: { state: "unknown", evidence: "missing_or_conditional_ram_requirement" },
      },
    },
  };
  assert.deepEqual(componentStatuses(lethalCompanyShape).map((p) => p.statusLabel), [
    "Spec not recognised", "Spec not recognised", "Not listed on Steam",
  ]);
  assert.equal(unknownCardSummary(lethalCompanyShape), "Specs incomplete or not recognised");
  assert.match(compatibilityReason(lethalCompanyShape), /couldn't automatically read.*processor and graphics.*Steam does not list memory/i);

  const partialBenchmarkGap = {
    type: "unknown",
    tier: {
      confidence: { level: "limited" },
      components: {
        cpu: { state: "meets", evidence: "listed_model" },
        gpu: { state: "unknown", evidence: "no_shared_gaming_benchmark" },
        ram: { state: "meets", evidence: "listed_ram" },
      },
    },
  };
  assert.equal(unknownCardSummary(partialBenchmarkGap), "✓ CPU · ✓ RAM · ? GPU no benchmark yet");
  assert.doesNotMatch(unknownCardSummary(partialBenchmarkGap), /Steam/);
  assert.match(compatibilityReason(partialBenchmarkGap), /processor and memory meet.*graphics could not be verified/i);

  const incompleteChecks = {
    type: "unknown",
    tier: {
      confidence: { level: "limited" },
      components: {
        cpu: { state: "meets", incomplete: true, checks: [{ state: "meets", evidence: "listed_cores" }, { state: "unknown", evidence: "unassessed_clock_threshold" }] },
        gpu: { state: "meets", incomplete: true, capabilityOnly: true, checks: [{ state: "unknown", evidence: "unassessed_gpu_directx_api" }] },
        ram: { state: "meets", evidence: "listed_ram" },
      },
    },
  };
  assert.equal(unknownCardSummary(incompleteChecks), "✓ RAM · ? CPU & GPU not fully verified");
  assert.deepEqual(componentStatuses(incompleteChecks).map((p) => p.status), ["partial", "partial", "meets"]);

  const noSteamSpecs = { type: "unknown", tier: { confidence: { level: "unassessed" }, components: null } };
  assert.equal(unknownCardSummary(noSteamSpecs), "No PC specs published on Steam");
  assert.equal(unknownCardSummary({ type: "likely", tier: { components: partialUnparsedGpu.tier.components } }), "");
});
