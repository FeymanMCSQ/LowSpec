import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { csvText } from "../prototype/public/csv.mjs";
import { collectGameCsv, hardwareCsv } from "../prototype/public/exports.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";
import worker from "../web/worker.mjs";
import { parseCsv } from "./helpers/csv.mjs";

test("CSV preserves quotes, commas, Unicode and newlines while neutralising formulas", () => {
  const values = ['Café, "cats"\nand games', '=HYPERLINK("https://example.com")', '  +1', '@SUM(A1)', '-title', '\tvalue', -5, false, null];
  const rows = parseCsv(csvText(values.map((_, i) => `column_${i}`), [values]));
  assert.deepEqual(rows[1], [values[0], ...values.slice(1, 6).map((value) => `'${value}`), "-5", "false", ""]);
  assert.equal(rows[0].length, values.length);
});

test("hardware exports include all models, aliases, variants and memory units", () => {
  const options = { snapshot: "snapshot", performanceModel: "version", cpus: [
    { id: "cpu", label: "CPU", aliases: ["Alias, CPU"], integratedGpu: "gpu" },
    { id: "other", label: "Other CPU", requiresVariant: true },
  ], ram: [1, 16] };
  const cpus = parseCsv(hardwareCsv("cpus", options));
  assert.equal(cpus.length, 3);
  assert.deepEqual(JSON.parse(cpus[1][2]), ["Alias, CPU"]);
  assert.equal(cpus[1][4], "gpu");
  assert.equal(cpus[2][3], "true");
  assert.deepEqual(parseCsv(hardwareCsv("ram", options))[1], ["1", "1024", "snapshot"]);
});

function catalogue(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of ["schema.sql", "full-discovery.sql"]) db.exec(readFileSync(new URL(`../web/${file}`, import.meta.url), "utf8"));
  db.exec(`INSERT INTO catalogue VALUES (1, 'csv-fixture', 'cleared', '["RPG","Puzzle"]');
    INSERT INTO requirement_groups VALUES (1, NULL, NULL, NULL, NULL, NULL, NULL, 0);
    CREATE TABLE game_cards (appid INTEGER PRIMARY KEY, header_image TEXT, positive INTEGER, negative INTEGER, tags TEXT);`);
  const title = db.prepare("INSERT INTO titles VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL)");
  const discovery = db.prepare("INSERT INTO discovery_titles VALUES (?, 1, ?, ?, ?, ?)");
  const metadata = db.prepare("INSERT INTO game_cards VALUES (?, NULL, 99, 1, '[\"Adventure\"]')");
  db.exec("BEGIN");
  for (let id = 1; id <= 1013; id++) {
    const name = id === 1 ? 'Export game "Café",\nchapter 1' : `Export game ${id}`;
    const price = id <= 1005 ? 0 : 1500;
    const genres = id <= 1006 ? '["RPG"]' : '["Puzzle"]';
    title.run(id, name, price, genres);
    discovery.run(id, id, name.toLowerCase(), price, genres);
    metadata.run(id);
  }
  db.exec("COMMIT");
  const env = { DB: sqliteBinding(() => db) };
  const fetcher = (path) => worker.fetch(new Request(`https://lowspec.test${path}`), env, { waitUntil() {} });
  return { fetcher };
}

test("CSV export spans batches and matches filtered JSON ranking without changing ordinary pagination", async (t) => {
  const { fetcher } = catalogue(t);
  const query = new URLSearchParams({ browse: "1", genre: "RPG", budget: "free", title: "Export game" });
  const first = await (await fetcher(`/api/games?${query}`)).json();
  assert.equal(first.pageSize, 24);
  assert.equal(first.shown, 1005);
  const expected = [];
  for (let page = 1; page <= first.pages; page++) {
    const params = new URLSearchParams(query);
    params.set("page", page);
    expected.push(...(await (await fetcher(`/api/games?${params}`)).json()).items.map(({ appid }) => String(appid)));
  }
  const progress = [];
  const output = await collectGameCsv(query, { fetcher, expectedRows: 1005, onProgress: (...value) => progress.push(value) });
  const rows = parseCsv(output.parts.join(""));
  const column = (name) => rows[0].indexOf(name);
  assert.equal(rows.length, 1006);
  assert.deepEqual(rows.slice(1).map((row) => row[0]), expected);
  assert.equal(rows[1][column("name")], first.items[0].name);
  assert.equal(rows[1][column("positive_reviews")], "99");
  assert.equal(rows[1][column("review_percent")], "99");
  assert.equal(rows[1][column("genre_filter")], "RPG");
  assert.equal(rows[1][column("compatibility")], "");
  assert.deepEqual(progress, [[1000, 1005], [1005, 1005]]);

  query.delete("browse");
  for (const [key, value] of Object.entries({ cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: "16", modernDirectX: "1", view: "unknown" })) query.set(key, value);
  const assessed = await collectGameCsv(query, { fetcher });
  const assessedRows = parseCsv(assessed.parts.join(""));
  assert.equal(assessedRows.length, 1006);
  assert.ok(assessedRows.slice(1).every((row) => row[column("compatibility")] === "unknown"));
  assert.equal(assessedRows[1][column("selected_ram_gib")], "16");
  assert.equal(assessedRows[1][column("confidence")], "unassessed");
  assert.equal((await fetcher(`/api/games?${query}&format=xlsx`)).status, 400);
});

test("cancelled, failed and changed-snapshot exports do not return partial downloads", async (t) => {
  const { fetcher } = catalogue(t);
  const query = new URLSearchParams({ browse: "1" });
  const controller = new AbortController();
  let requests = 0;
  await assert.rejects(collectGameCsv(query, {
    signal: controller.signal, fetcher: (path) => { requests++; return fetcher(path); },
    onProgress: () => controller.abort(),
  }), { name: "AbortError" });
  assert.equal(requests, 1);
  const lastBatch = new AbortController();
  await assert.rejects(collectGameCsv(new URLSearchParams({ browse: "1", title: "chapter 1" }), {
    signal: lastBatch.signal, fetcher, onProgress: () => lastBatch.abort(),
  }), { name: "AbortError" });
  await assert.rejects(collectGameCsv(query, { fetcher: async () => new Response('{"error":"Try again"}', { status: 503 }) }), /Try again/);
  await assert.rejects(collectGameCsv(query, { fetcher: async (path) => {
    const response = await fetcher(path);
    if (new URL(path, "https://lowspec.test").searchParams.get("page") === "2") response.headers.set("X-Catalogue-Snapshot", "new-snapshot");
    return response;
  } }), /results changed/);
});
