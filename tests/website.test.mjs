import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../web/worker.mjs";
import { parseDxDiag } from "../prototype/public/dxdiag.mjs";
import defaultOptions from "../api/options.mjs";
import defaultGames from "../api/games.mjs";
import defaultGame from "../api/game.mjs";
import { catalogueHandler } from "../web/vercel-catalogue.mjs";

const candidate = process.env.LOWSPEC_RELEASE_DIR;
const vercelOptions = candidate ? catalogueHandler(false, candidate) : defaultOptions;
const vercelGames = candidate ? catalogueHandler(false, candidate) : defaultGames;
const vercelGame = candidate ? catalogueHandler(true, candidate) : defaultGame;

test("DxDiag import reads hardware fields only and supports UTF-16 reports", () => {
  const report = [
    "Machine name: EXAMPLE-PC",
    "Processor: Intel(R) Core(TM) i5-8250U CPU @ 1.60GHz (8 CPUs), ~1.8GHz",
    "Memory: 8192MB RAM",
    "Available OS Memory: 7936MB RAM",
    "Card name: Intel(R) UHD Graphics 620",
    "Card name: Microsoft Basic Render Driver",
    "Card name: Intel(R) UHD Graphics 620",
    "Card name: NVIDIA GeForce RTX 3060 Laptop GPU",
  ].join("\r\n");
  const expected = {
    cpu: "Intel(R) Core(TM) i5-8250U CPU @ 1.60GHz",
    ram: 8,
    gpus: ["Intel(R) UHD Graphics 620", "NVIDIA GeForce RTX 3060 Laptop GPU"],
  };
  assert.deepEqual(parseDxDiag(new TextEncoder().encode(report)), expected);
  assert.deepEqual(parseDxDiag(Buffer.from(`\uFEFF${report}`, "utf16le")), expected);
  assert.equal(parseDxDiag(new TextEncoder().encode("Machine name: EXAMPLE-PC")), null);
});

function setup(t, demo = true) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL("../web/schema.sql", import.meta.url), "utf8"));
  if (demo) sqlite.exec(readFileSync(new URL("../web/demo.sql", import.meta.url), "utf8"));
  const env = {
    DB: {
      prepare(sql) {
        const stmt = sqlite.prepare(sql);
        let args = [];
        return {
          bind(...values) { args = values; return this; },
          first() { return stmt.get(...args); },
          all() { return { results: stmt.all(...args) }; },
          run() { return { meta: stmt.run(...args) }; },
        };
      },
    },
    ASSETS: { fetch: () => new Response("Homepage") },
    ANALYTICS_SAMPLE_RATE: "1",
  };
  const request = (path, init) => worker.fetch(new Request(`https://lowspec.test${path}`, init), env, { waitUntil() {} });
  const post = (path, body, headers = {}) => request(path, {
    method: "POST", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Origin: "https://lowspec.test", ...headers },
  });
  return { sqlite, request, post };
}

test("assets remain available with no catalogue and Worker refuses private catalogue rows", async (t) => {
  const { sqlite, request } = setup(t, false);
  assert.equal(await (await request("/")).text(), "Homepage");
  assert.equal((await request("/api/options")).status, 503);
  sqlite.exec("INSERT INTO catalogue VALUES (1, 'restricted', 'private', '[]')");
  assert.equal((await request("/api/options")).status, 503);
  assert.equal((await request("/")).status, 200);
});

test("shortlists paginate and keep borderline candidates out of recommendations", async (t) => {
  const { request } = setup(t);
  const query = new URLSearchParams({
    cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: "8", modernDirectX: "1",
  });
  const data = await (await request(`/api/games?${query}`)).json();
  assert.equal(data.scope, "shortlist");
  assert.equal(data.pages, 2);
  assert.equal(data.actionable, 10);
  assert.equal(data.counts.borderline, 1);
  assert.ok(data.items.every((item) => item.actionable && item.storeUrl === null));
  query.set("view", "borderline");
  const alternate = await (await request(`/api/games?${query}`)).json();
  assert.deepEqual(alternate.items.map(({ type, actionable }) => [type, actionable]), [["borderline", false]]);

  query.set("view", "tested");
  const noMeasurements = await (await request(`/api/games?${query}`)).json();
  assert.equal(noMeasurements.shown, 0);
  query.set("fallback", "1");
  const fallback = await (await request(`/api/games?${query}`)).json();
  assert.equal(fallback.view, "all");
  assert.equal(fallback.requestedView, "tested");
  assert.equal(fallback.counts.tested, 0);
  assert.equal(fallback.items.length, 8);

  query.set("view", "actionable");
  query.set("cpu", "amd ryzen 7 5800h");
  query.set("gpu", "amd radeon vega 8");
  const amdDemo = await (await request(`/api/games?${query}`)).json();
  assert.ok(amdDemo.items.some(({ classification }) => classification === "documented_minimum"));
});

test("feedback and privacy preferences update aggregate counters only", async (t) => {
  const { sqlite, post } = setup(t);
  assert.equal((await post("/api/analytics", { event: "page_view" }, { "Sec-GPC": "1" })).status, 204);
  assert.equal((await post("/api/analytics", { event: "page_view" }, { DNT: "1" })).status, 204);
  assert.equal(sqlite.prepare("SELECT count(*) AS total FROM daily_events").get().total, 0);
  assert.equal((await post("/api/analytics", { event: "page_view" })).status, 204);
  assert.equal(sqlite.prepare("SELECT count FROM daily_events").get().count, 1);
  assert.equal((await post("/api/feedback", { appid: 1, outcome: "played" }, { Origin: "https://other.test" })).status, 403);
  assert.equal((await post("/api/feedback", { appid: 999, outcome: "played" })).status, 404);
  assert.equal((await post("/api/feedback", { appid: 1, outcome: "unrecognised" })).status, 400);
  assert.equal((await post("/api/feedback", { appid: 1, outcome: "played" })).status, 201);
  assert.equal((await post("/api/feedback", { appid: 1, outcome: "played" })).status, 201);
  const row = sqlite.prepare("SELECT appid, outcome, count FROM feedback").get();
  assert.deepEqual({ ...row }, { appid: 1, outcome: "played", count: 2 });
});

test("an exact benchmark can surface a title outside the usual shortlist", async (t) => {
  const { sqlite, request } = setup(t);
  sqlite.exec(`INSERT INTO titles (appid, name, genres) VALUES (14, 'Benchmark fixture', '["Puzzle"]');
    INSERT INTO measurements VALUES (14, 'intel core i5-8250u', 'intel uhd graphics 620', 8192, '{"average_fps":42}');`);
  const query = new URLSearchParams({
    cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: "8", modernDirectX: "1", view: "tested",
  });
  const response = await request(`/api/games?${query}`);
  assert.equal(response.status, 200);
  const { items } = await response.json();
  assert.equal(items[0].appid, 14);
  assert.equal(items[0].observation.average_fps, 42);
});

test("Vercel serves the complete catalogue with repaired compatibility and enriched game pages", async () => {
  const response = await vercelOptions.fetch(new Request("https://lowspec.test/api/options"));
  assert.equal(response.status, 200);
  const { demo, readOnly, completeCatalogue, gameMetadata, defaults, snapshot, cpus, gpus } = await response.json();
  assert.equal(demo, false);
  assert.equal(readOnly, true);
  assert.equal(completeCatalogue, true);
  assert.equal(gameMetadata, true);
  assert.equal(snapshot, "921589ebd591759d3b42c295");
  assert.equal(cpus.find(({ id }) => id === "intel core i5-1240p")?.integratedGpu, "intel iris xe 80 eu");
  assert.equal(cpus.find(({ id }) => id === "intel core i7-1260p")?.integratedGpu, "intel iris xe 96 eu");
  assert.equal(cpus.find(({ id }) => id === "intel n100")?.integratedGpu, "intel uhd graphics 24eu");
  assert.equal(cpus.find(({ id }) => id === "amd ryzen 7 7840hs")?.integratedGpu, "amd radeon 780m");
  assert.ok(gpus.some(({ id, aliases }) => id === "amd custom gpu 0932" && aliases.includes("AMD Custom GPU 0932")));
  assert.ok(gpus.some(({ id }) => id === "nvidia rtx 4060 laptop gpu"));
  const query = new URLSearchParams({ ...defaults, modernDirectX: "1" });
  const games = await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${query}`));
  assert.equal(games.status, 200);
  const { items } = await games.json();
  assert.ok(items.length > 0);
  assert.ok(items.every(({ storeUrl, appid }) => storeUrl === `https://store.steampowered.com/app/${appid}/`));

  const iris = new URLSearchParams({ cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: "16", modernDirectX: "1" });
  const irisResponse = await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${iris}`));
  assert.equal(irisResponse.status, 200);
  const { items: irisGames, actionable } = await irisResponse.json();
  assert.ok(irisGames.length > 0);
  assert.ok(actionable >= 2_331);
  iris.set("view", "best");
  const best = await (await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${iris}`))).json();
  assert.equal(best.scope, "catalogue");
  assert.equal(best.pageSize, 24);
  assert.equal(best.items.length, 24);
  assert.equal(best.shown, best.actionable + best.counts.borderline);
  assert.ok(best.counts.borderline >= 13_211);
  assert.ok(best.items.every(({ actionable, type }) => actionable || type === "borderline"));
  iris.set("page", "13");
  const next = await (await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${iris}`))).json();
  assert.equal(next.page, 13);
  assert.equal(next.items.length, 24);
  assert.ok(next.items.every(({ appid }) => !best.items.some((game) => game.appid === appid)));
  iris.set("view", "all");
  iris.set("page", "999999");
  const last = await (await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${iris}`))).json();
  assert.equal(last.shown, 154_152);
  assert.equal(last.page, last.pages);
  assert.ok(last.counts.unknown > 0);
  assert.ok(last.items.length > 0);

  iris.delete("page");
  iris.set("title", "Stardew Valley");
  const search = await (await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${iris}`))).json();
  assert.equal(search.items[0].appid, 413150);
  assert.equal(search.items[0].type, "likely");
  assert.match(search.items[0].headerImage, /^https:\/\/[^/]+\.steamstatic\.com\//);
  assert.ok(search.items[0].reviews.total > 0);
  assert.ok(search.items[0].tags.length > 0);
  const detail = await (await vercelGame.fetch(new Request(`https://lowspec.test/api/game?appid=413150&${iris}`))).json();
  assert.equal(detail.type, search.items[0].type);
  assert.equal(detail.tier.components.cpu.evidence, "legacy_cpu_clock_estimate");
  assert.equal(detail.tier.components.gpu.evidence, "shared_graphics_memory_estimate");
  assert.equal(detail.headerImage, search.items[0].headerImage);
  assert.deepEqual(detail.reviews, search.items[0].reviews);
  assert.match(detail.description, /Stardew Valley/i);
  assert.ok(detail.screenshots.length > 0);
  assert.equal(detail.developers, "ConcernedApe");
  assert.equal(detail.publishers, "ConcernedApe");
  assert.match(detail.releaseDate, /2016/);
  assert.equal(Object.hasOwn(detail, "publisherMinimum"), false);

  const missing = await vercelGame.fetch(new Request("https://lowspec.test/api/game?appid=773620"));
  assert.equal(missing.status, 200);
  const missingMedia = await missing.json();
  assert.equal(missingMedia.gameMetadata, true);
  assert.equal(missingMedia.headerImage, null);
  assert.equal(missingMedia.description, null);
  assert.deepEqual(missingMedia.screenshots, []);
  iris.delete("title");
  iris.set("genre", "Strategy");
  iris.set("budget", "10");
  const filtered = await (await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${iris}`))).json();
  assert.ok(filtered.items.length > 0);
  const genreDatabase = new DatabaseSync(candidate ? `${candidate}/catalogue.sqlite` : "web/releases/catalogue.sqlite", { readOnly: true });
  try {
    const membership = genreDatabase.prepare(`
      SELECT 1 FROM discovery_genre_members WHERE appid = ?
      AND (mask & (SELECT bit FROM discovery_genre_cards WHERE genre = 'Strategy')) != 0
    `);
    assert.ok(filtered.items.every(({ appid, priceCents }) =>
      membership.get(appid) && priceCents <= 1000 && priceCents != null));
  } finally {
    genreDatabase.close();
  }

  const cpu = "amd ryzen 7 9800x3d";
  const gpu = "nvidia rtx 2080 ti";
  assert.ok(cpus.some(({ id }) => id === cpu));
  assert.ok(gpus.some(({ id }) => id === gpu));
  const measured = new URLSearchParams({ cpu, gpu, ram: "64", modernDirectX: "1", view: "tested" });
  const evidence = await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${measured}`));
  assert.equal(evidence.status, 200);
  const tested = (await evidence.json()).items;
  assert.ok(tested.some(({ name, observation }) => name === "Cyberpunk 2077" && (
    observation.runs?.some(({ average_fps }) => average_fps > 0) || observation.average_fps > 0
  )));

  for (const url of ["https://lowspec.test/api/game?appid=413150&render=html", "https://lowspec.test/game/413150"]) {
    const seoPage = await vercelGame.fetch(new Request(url));
    assert.equal(seoPage.status, 200, url);
    assert.match(seoPage.headers.get("content-type"), /text\/html/);
    assert.equal(seoPage.headers.get("x-robots-tag"), null);
    const seoHtml = await seoPage.text();
    assert.match(seoHtml, /<title>Can my PC run Stardew Valley\? Low-Spec Requirements \| LowSpec<\/title>/);
    assert.match(seoHtml, /<link rel="canonical" href="https:\/\/lowspecgames\.com\/game\/413150">/);
    assert.match(seoHtml, /"@type":"VideoGame"/);
  }

  const missingSeo = await vercelGame.fetch(new Request("https://lowspec.test/game/999999999"));
  assert.equal(missingSeo.status, 404);
  assert.equal(missingSeo.headers.get("x-robots-tag"), "noindex, nofollow");
});
