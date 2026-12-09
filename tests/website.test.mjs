import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../web/worker.mjs";
import vercelOptions from "../api/options.mjs";
import vercelGames from "../api/games.mjs";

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

test("Vercel serves the fictional catalogue with read-only search", async () => {
  const response = await vercelOptions.fetch(new Request("https://lowspec.test/api/options"));
  assert.equal(response.status, 200);
  const { demo, readOnlyDemo, defaults } = await response.json();
  assert.equal(demo, true);
  assert.equal(readOnlyDemo, true);
  const query = new URLSearchParams({ ...defaults, modernDirectX: "1" });
  const games = await vercelGames.fetch(new Request(`https://lowspec.test/api/games?${query}`));
  assert.equal(games.status, 200);
  assert.equal((await games.json()).items[0].name, "Paper Harbor");
});
