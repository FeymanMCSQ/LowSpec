// G0 development regression. Only open the verified public bundle. Never export
// publisher prose, descriptions, hardware reports, user storage or raw DB rows.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve as absolutePath } from "node:path";
import { fileURLToPath } from "node:url";
import { root, verifyBundle } from "../release-bundle.mjs";
import { discoveryProfile, linkedGraphics } from "../../prototype/hardware.mjs";
import { ASSESSED_TYPES, ASSESSMENT_VERSION } from "../../prototype/performance/assessment.mjs";
import { HARDWARE_REFERENCE } from "../../prototype/performance/model.mjs";
import { decodeTier } from "../../runtime/compatibility.mjs";
import { searchParams } from "../../web/catalogue.mjs";
import { searchCatalogue } from "../../web/full-discovery.mjs";
import { openReleaseDatabase } from "../../web/release-database.mjs";
import { sqliteBinding } from "../../web/sqlite-binding.mjs";
import worker from "../../web/worker.mjs";

const output = new URL("../../docs/reliability/evidence/discovery.json", import.meta.url);
const input = { cpu: "AMD Ryzen 5 9600X", gpu: "AMD Radeon Graphics 128SP", ram: 32, modernDirectX: "1" };
const favourite = 1086940;
const cases = [105600, 413150, 1169040, 2373630, 333640, 1621690];
const signals = ["RPG", "Sandbox", "Exploration", "Loot", "Looting", "Item Collection", "Collectathon",
  "Open World", "Crafting", "CRPG"];
const digest = (items) => createHash("sha256").update(JSON.stringify(items.map(({ appid }) => appid))).digest("hex");
const discoveryKeyFields = ["nonExact", "grade", "actionableDescending", "reconstructedRankCode", "cataloguePosition", "appid"];

// Explain the historical rankCode in web/full-discovery.mjs. Actual positions
// below come from searchCatalogue, never from re-sorting with this explanation.
function rankCode({ tier }) {
  const band = tier.suitability?.central ?? 1;
  const penalty = tier.confidence.level === "unassessed" ? 9
    : (band >= 1.25 ? 0 : band >= 1 ? 1 : 2) + tier.confidence.incompleteComponents * 2;
  return ASSESSED_TYPES.indexOf(tier.status) * 10 + penalty;
}

const firstPage = (items) => items.map((game) => [
  game.appid, game.name, game.type, rankCode(game), game.reviews?.total ?? null,
]);

const discoveryKey = (game, position) => [1, ASSESSED_TYPES.indexOf(game.type), Number(game.actionable),
  rankCode(game), position, game.appid];

// Verify the explanatory keys against the complete returned order, then count
// each preceding game once by the first field that separated it from a case.
export function explainOrder(keys, wanted) {
  const firstDifference = (a, b) => a.findIndex((value, i) => value !== b[i]);
  const result = new Map();
  for (const [index, key] of keys.entries()) {
    assert.ok(key.length === discoveryKeyFields.length && key.every(Number.isFinite));
    if (index) {
      const prior = keys[index - 1];
      const field = firstDifference(prior, key);
      assert.ok(field === 2 ? prior[field] > key[field] : prior[field] < key[field],
        "The G0 ordering explanation disagrees with shared discovery.");
    }
    if (!wanted.includes(key.at(-1))) continue;
    const aheadBy = Object.fromEntries(discoveryKeyFields.map((field) => [field, 0]));
    for (let i = 0; i < index; i++) aheadBy[discoveryKeyFields[firstDifference(keys[i], key)]]++;
    result.set(key.at(-1), { rank: index + 1, aheadBy });
  }
  return result;
}

async function replay(db, bundle) {
  const env = { READ_ONLY: true, DB: sqliteBinding(() => db) };
  async function api(path, query = {}) {
    const url = new URL("/api/" + path, "https://lowspec.test");
    url.search = new URLSearchParams(query);
    const response = await worker.fetch(new Request(url), env, { waitUntil() {} });
    assert.equal(response.status, 200, url.pathname + url.search);
    return response.json();
  }
  const options = await api("options");
  assert.ok(options.readOnly && options.completeCatalogue && options.snapshot === bundle.snapshot);
  const info = { revision: options.snapshot, genres: options.genres, mode: "cleared" };
  const resolve = (params) => searchParams(new URLSearchParams(params), info);
  const config = resolve(input);
  const profile = discoveryProfile(config, { extended: true });
  const collections = db.prepare("SELECT genre, bit, members FROM discovery_genre_cards ORDER BY genre").all();
  const queries = {};
  const ranks = {};
  for (const genre of ["", "Sandbox", "RPG"]) {
    const query = { ...input, genre, budget: "any", view: "best", fallback: "1" };
    const { items, profile: reported, ...page } = await api("games", query);
    assert.equal(reported.ram, config.ram);
    const strict = await api("games", { ...query, fallback: "0" });
    assert.equal(strict.total, page.total);
    const result = queries[genre || "unfiltered"] = {
      ...page, withoutFallback: { shown: strict.shown, view: strict.view }, firstPage: firstPage(items),
    };
    if (!genre) continue;
    const card = collections.find((entry) => entry.genre === genre);
    assert.equal(page.total, card.members);
    // Change only the delivery size, obtaining a full ordered AppID digest
    // and exact ranks even for titles buried thousands of rows below page 1.
    const all = await searchCatalogue(env.DB, info, resolve(query), card.bit, page.total);
    assert.equal(all.items.length, page.shown);
    assert.equal(digest(all.items.slice(0, page.pageSize)), digest(items));
    result.orderedAppidsSha256 = digest(all.items);
    const positions = new Map(db.prepare(`SELECT appid, position FROM discovery_titles
      JOIN discovery_genre_members USING (appid) WHERE mask & ? <> 0`).all(card.bit)
      .map(({ appid, position }) => [appid, position]));
    assert.equal(new Set(all.items.map(({ appid }) => appid)).size, page.shown);
    ranks[genre] = explainOrder(all.items.map((game) => discoveryKey(game, positions.get(game.appid))), cases);
  }
  const duplicate = new URLSearchParams({ ...input, genre: "Sandbox", view: "best", fallback: "1" });
  duplicate.append("genre", "RPG");
  const both = await api("games", duplicate);
  const favouriteTags = JSON.parse(db.prepare("SELECT tags FROM game_cards WHERE appid=?").get(favourite).tags);
  const candidates = [];
  for (const appid of cases) {
    const row = db.prepare(`SELECT t.*, g.era, d.position FROM titles t JOIN discovery_titles d USING (appid)
      JOIN requirement_groups g USING (group_id) WHERE t.appid=?`).get(appid);
    if (!row) {
      candidates.push({ appid, present: false });
      continue;
    }
    const game = await api("game", { ...input, appid });
    const exact = await api("games", { ...input, title: row.name, view: "all" });
    assert.equal(exact.items[0].appid, appid);
    assert.deepEqual(exact.items[0].tier, game.tier);
    const memberships = db.prepare(`SELECT genre FROM discovery_genre_members, discovery_genre_cards
      WHERE appid=? AND mask & bit <> 0 ORDER BY genre`).all(appid).map(({ genre }) => genre);
    const outcomes = {};
    for (const [genre, positions] of Object.entries(ranks)) {
      const { rank = null, aheadBy = null } = positions.get(appid) ?? {};
      const page = queries[genre];
      const reason = !memberships.includes(genre) ? "outside_collection"
        : !rank ? "outside_view" : page.view !== page.requestedView ? "fallback_only" : "matched";
      outcomes[genre] = { reason, rank, page: rank && Math.ceil(rank / page.pageSize), aheadBy };
    }
    const { reviews, tags, type, classification, tier, actionable } = game;
    candidates.push({
      appid, name: row.name, present: true, exactTitleFirstAndDetailTierEqual: true,
      windowsMinimum: decodeTier(row), cpuEraBucket: row.era, type, classification, actionable,
      matchingObservation: Boolean(game.observation), tier,
      preferenceEvidence: {
        releaseDate: game.releaseDate, genres: game.genres, memberships, tagCount: tags.length,
        exactTagPositions: Object.fromEntries(signals.filter((tag) => tags.includes(tag)).map((tag) => [tag, tags.indexOf(tag) + 1])),
        tagsAlsoOnFavourite: tags.filter((tag) => favouriteTags.includes(tag)),
      },
      reviews, smoothedSentiment: reviews && (reviews.positive + 30) / (reviews.total + 50),
      discoveryKey: discoveryKey(game, row.position),
      outcomes,
    });
  }
  return {
    caseId: "C001", version: 1, split: "development", bundle, assessmentVersion: ASSESSMENT_VERSION,
    provenance: "Local replay of the cleared snapshot. The original customer result list was not supplied.",
    input, assumptions: "32 GB DDR5 entered as 32 GiB. Windows 10/11 runtime default on. DDR type and channels are not input fields.",
    hardware: {
      profile, cpuReference: Object.hasOwn(HARDWARE_REFERENCE.cpu, config.cpu),
      gpuReference: Object.hasOwn(HARDWARE_REFERENCE.gpu, config.gpu),
      linkedGraphics: linkedGraphics(config.cpu) ?? null,
      genericGpuResolution: resolve({ ...input, gpu: "AMD Radeon Graphics" }).gpu,
    },
    preferences: {
      wanted: ["Sandbox", "RPG", "Exploration", "Looting and item collection", "Relatively modern"],
      favourite: { appid: favourite, name: "Baldur's Gate 3" },
      method: "One collection per request. Exact tag positions, date and favourite overlap are descriptive only. No independent relevance labels.",
      checkedTags: signals, selectable: signals.filter((name) => options.genres.includes(name)),
      repeatedGenre: { requested: duplicate.getAll("genre"), parsed: resolve(duplicate).genre, total: both.total,
        sameFirstPageAsSandbox: JSON.stringify(firstPage(both.items)) === JSON.stringify(queries.Sandbox.firstPage) },
    },
    firstPageFields: ["appid", "name", "type", "reconstructedRankCode", "reviewCount"],
    discoveryKeyFields,
    aheadBy: "Number of preceding results by first differing sort field. Complete returned order checked against reconstructed keys.",
    ranking: "Catalogue position uses (positive + 30) / (total + 50) descending, then total descending and AppID. Ranks and pages are one-based within the returned view.",
    conditions: "Parsed Windows minimum only. Alternative branches and unresolved flags are preserved. No separate optional-condition annotation is available. Runtime support alone does not establish graphics performance.",
    queries, candidates,
  };
}

// Opt-in browser replay keeps the JSON run independent of browser availability.
async function browserReplay(expected) {
  const { chromium, devices } = await import("@playwright/test");
  const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(chrome) ? chrome : undefined);
  const url = "http://127.0.0.1:3095";
  const server = spawn(process.execPath, ["--experimental-sqlite", "prototype/server.mjs"], {
    cwd: root, windowsHide: true, stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, LOWSPEC_HOST: "127.0.0.1", LOWSPEC_PORT: "3095", LOWSPEC_EMPTY: "0",
      LOWSPEC_DB: "", LOWSPEC_RELEASE_DIR: "" },
  });
  let browser;
  try {
    const [ready] = await once(server.stdout, "data", { signal: AbortSignal.timeout(30000) });
    assert.ok(ready.toString().includes(url));
    browser = await chromium.launch({ executablePath });
    for (const device of ["Desktop Chrome", "Pixel 7"]) {
      const page = await browser.newPage(devices[device]);
      page.setDefaultTimeout(45000);
      await page.route("**/*", (route) => new URL(route.request().url()).origin === url ? route.continue() : route.abort());
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.locator("#more-genres summary").click();
      const button = page.locator('#genre-list [data-genre="Sandbox"]');
      const initiallyInMenu = await button.evaluate((el) => {
        const area = el.closest("#genre-list").getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return box.top >= area.top && box.bottom <= area.bottom;
      });
      await button.click();
      assert.equal(await page.locator("#genre").inputValue(), "Sandbox");
      await page.locator("#hardware-options > summary").click();
      await page.locator("#cpu").fill(input.cpu);
      await page.locator("#gpu").fill(input.gpu);
      await page.locator("#ram").selectOption(String(input.ram));
      const response = page.waitForResponse((response) => {
        const request = new URL(response.url());
        return request.pathname === "/api/games" && request.searchParams.get("view") === "best";
      });
      await page.locator("#find").click();
      const result = await (await response).json();
      assert.equal(result.total, expected.total);
      assert.deepEqual(firstPage(result.items), expected.firstPage);
      await page.locator("#evidence-notice").waitFor({ state: "visible" });
      const selected = await page.locator("#view").inputValue();
      assert.equal(selected, expected.view);
      console.log(JSON.stringify({ device, viewport: page.viewportSize(), sandboxFullyVisibleBeforeMenuScroll: initiallyInMenu,
        requested: result.requestedView, selected, total: result.total, notice: await page.locator("#evidence-notice").innerText() }));
      await page.close();
    }
  } finally {
    server.kill();
    await browser?.close();
  }
}

async function main() {
  const mode = process.argv[2];
  if (mode === "--browser") {
    await verifyBundle();
    return browserReplay(JSON.parse(await readFile(output, "utf8")).queries.Sandbox);
  }
  assert.ok([undefined, "--check", "--write"].includes(mode), "Use --check, --write, --browser or omit for stdout");
  const bundle = await verifyBundle();
  const db = await openReleaseDatabase(true);
  try {
    const report = await replay(db, bundle);
    if (mode === "--check") {
      assert.deepEqual(report, JSON.parse(await readFile(output, "utf8")));
      console.log("C001 discovery replay matches frozen evidence.");
    } else if (mode === "--write") {
      await mkdir(new URL(".", output), { recursive: true });
      await writeFile(output, JSON.stringify(report, null, 2) + "\n");
    } else console.log(JSON.stringify(report, null, 2));
  } finally {
    db.close();
  }
}

if (process.argv[1] && absolutePath(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
