// G4 workflow and cross-surface verification harness (Protocol F).
// Runs locally against the verified public release bundle without network access.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve as absolutePath } from "node:path";
import { fileURLToPath } from "node:url";
import { root, verifyBundle } from "../release-bundle.mjs";
import { parseCsv } from "../../tests/helpers/csv.mjs";
import { verdictLabel } from "../../prototype/public/verdict.mjs";

const output = new URL("../../docs/reliability/g4/workflow.json", import.meta.url);
const c001 = { cpu: "AMD Ryzen 5 9600X", gpu: "AMD Radeon Graphics 128SP", ram: "32" };
const c002 = { cpu: "Intel Core i5-8265U", gpu: "Intel UHD Graphics 620", ram: "16" };
const c001Probes = [105600, 413150, 1169040, 2373630, 333640, 1621690];

function chromePath() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  return existsSync(chrome) ? chrome : undefined;
}

async function waitForGames(page, predicate) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/games" && predicate(url.searchParams);
  });
}

async function runDeviceSuite(browser, origin, deviceName, contextOptions) {
  const page = await browser.newPage(contextOptions);
  page.setDefaultTimeout(45_000);
  await page.route("**/*", (route) => {
    const reqUrl = new URL(route.request().url());
    if (reqUrl.origin === origin) return route.continue();
    if (reqUrl.hostname.endsWith(".steamstatic.com")) {
      return route.fulfill({ path: `${root}/prototype/public/assets/desk.webp`, contentType: "image/webp" });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    window.__clipboardLog = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__clipboardLog.push(text); } },
    });
  });

  const checks = {};
  try {
    // 1. Initial load, layout integrity, and method dialog completeness.
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await page.locator(".game-card").first().waitFor({ state: "visible" });
    const overflowInitial = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.ok(overflowInitial, `${deviceName}: initial horizontal overflow`);
    const firstRowVisible = await page.locator(".game-card .artwork").first().evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.top < window.innerHeight && box.bottom > 0;
    });
    await page.locator("#open-method").click();
    const methodText = await page.locator("#method").innerText();
    for (const label of ["Strong match", "Likely playable", "Worth trying", "Known incompatibility",
      "Below estimated requirements", "Compatibility uncertain", "Compatibility unassessed"]) {
      assert.ok(methodText.includes(label), `${deviceName}: method dialog missing ${label}`);
    }
    await page.locator("#close-method").click();
    checks.initialAndMethod = { passed: true, noHorizontalOverflow: overflowInitial, firstRowVisible };

    // 2. U2 Sandbox discoverability in More genres + filter input.
    await page.locator("#more-genres summary").click();
    const sandboxBtn = page.locator('#genre-list [data-genre="Sandbox"]');
    const sandboxVisibleBeforeScroll = await sandboxBtn.evaluate((el) => {
      const area = el.closest("#genre-list").getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return box.top >= area.top && box.bottom <= area.bottom;
    });
    await page.locator("#genre-filter").fill("sand");
    assert.equal(await sandboxBtn.isVisible(), true);
    await page.locator("#genre-filter").fill("");
    await page.locator("#more-genres summary").click();
    checks.sandboxDiscoverability = { passed: true, visibleBeforeMenuScroll: sandboxVisibleBeforeScroll };

    // 3. Manual hardware entry + GPU variant ambiguity + host resolution.
    await page.locator("#hardware-options > summary").click();
    await page.locator("#cpu").fill("Intel Processor N100");
    await page.locator("#ram").selectOption("8");
    await page.locator("#gpu").fill("GeForce RTX 4060");
    await page.locator("#gpu").press("Enter");
    const variantError = await page.locator("#field-error").innerText();
    assert.match(variantError, /variant/i);
    await page.locator("#gpu").fill("Intel UHD Graphics");
    const n100Resp = waitForGames(page, (p) => p.get("gpu") === "intel uhd graphics 24eu");
    await page.locator("#gpu").press("Enter");
    const n100Data = await (await n100Resp).json();
    assert.equal(n100Data.view, "best");
    checks.manualAndAmbiguity = { passed: true, variantBlocked: true, hostResolvedGpu: n100Data.profile.gpu };

    // 4. DxDiag import with dual-GPU ambiguity resolution (catalogue page).
    await page.locator("#open-helper").click();
    await page.locator("#dxdiag-file").setInputFiles({
      name: "DxDiag.txt", mimeType: "text/plain",
      buffer: Buffer.from([
        "\uFEFFMachine name: TEST-DUAL-GPU",
        "Processor: 12th Gen Intel(R) Core(TM) i5-1240P (16 CPUs), ~1.7GHz",
        "Memory: 16384MB RAM",
        "Card name: Intel(R) Iris(R) Xe Graphics",
        "Card name: NVIDIA GeForce RTX 4060 Laptop GPU",
      ].join("\r\n"), "utf16le"),
    });
    assert.equal(await page.locator("#gpu").inputValue(), "");
    const dualButtons = await page.locator("#detected-gpus button").allInnerTexts();
    assert.equal(dualButtons.length, 2);
    await page.locator("#detected-gpus button").first().click();
    const selectedGpu = await page.locator("#gpu").inputValue();
    assert.match(selectedGpu, /Iris Xe.*80 EU/i);
    const irisResp = waitForGames(page, (p) => p.get("ram") === "16" && p.get("view") === "best");
    await page.locator("#find").click();
    const irisData = await (await irisResp).json();
    assert.equal(irisData.view, "best");
    checks.dxdiagDualGpu = { passed: true, choicesPresented: dualButtons, selectedGpu };

    // 5. U1 No silent fallback + mode preservation + explicit broadening.
    // Switching to an unrecognised GPU while in Best matches + Sandbox leaves 0 positive/borderline
    // matches out of 1,764 Sandbox titles. LowSpec must preserve "best", show 0 cards, and offer explicit broadening.
    await page.locator("#filters summary").click();
    const sandBestResp = waitForGames(page, (p) => p.get("genre") === "Sandbox" && p.get("view") === "best");
    await page.locator("#genre").selectOption("Sandbox");
    await sandBestResp;
    await page.locator("#filters summary").click();
    await page.locator("#gpu").fill("Unlisted Example Graphics");
    const zeroResp = waitForGames(page, (p) => p.get("genre") === "Sandbox" && p.get("view") === "best" && p.get("gpu") === "Unlisted Example Graphics");
    await page.locator("#gpu").press("Enter");
    const zeroData = await (await zeroResp).json();
    assert.equal(zeroData.view, "best");
    assert.equal(zeroData.requestedView, "best");
    assert.equal(zeroData.items.length, 0);
    assert.ok(zeroData.total > 0);
    assert.equal(await page.locator("#view").inputValue(), "best");
    assert.equal(await page.locator(".game-card").count(), 0);
    const emptyVisible = await page.locator("#empty").isVisible();
    assert.ok(emptyVisible, `${deviceName}: expected clear empty state`);
    const broadenBtn = page.locator("#show-all-evidence");
    assert.ok(await broadenBtn.isVisible(), `${deviceName}: expected explicit broadening button`);
    const allResp = waitForGames(page, (p) => p.get("view") === "all" && p.get("genre") === "Sandbox");
    await broadenBtn.click();
    const allData = await (await allResp).json();
    assert.equal(allData.view, "all");
    assert.ok(await page.locator("#evidence-notice").isVisible());
    assert.match(await page.locator("#evidence-notice").innerText(), /uncertain|incompatibilities/i);
    assert.ok(await page.locator(".game-card").count() > 0);
    checks.noSilentFallback = {
      passed: true, preservedView: "best", emptyCardCount: 0,
      broadenedTotal: allData.shown, nonRecommendedNoticeShown: true,
    };

    // Restore Iris Xe 80 EU for mode preservation, title search, preference, export, and back-nav checks.
    await page.locator("#gpu").fill("Intel Iris Xe · 80 EU");
    const restoreIris = waitForGames(page, (p) => p.get("gpu") === "intel iris xe 80 eu");
    await page.locator("#gpu").press("Enter");
    await restoreIris;

    // 6. Mode preservation across genre tiles, non-recommended headings, & title search round-trip with reload.
    await page.locator("#filters summary").click();
    const clearSandResp = waitForGames(page, (p) => p.get("genre") === "");
    await page.locator("#genre").selectOption("");
    await clearSandResp;
    const nonRecHeadings = {};
    for (const [mode, expectedHeading] of [
      ["unknown", "Uncertain or unassessed"],
      ["below", "Known incompatibilities"],
      ["estimated", "Below estimated requirements"],
    ]) {
      const resp = waitForGames(page, (p) => p.get("view") === mode);
      await page.locator("#view").selectOption(mode);
      await resp;
      const heading = await page.locator("#results-title").innerText();
      assert.notEqual(heading, "Game recommendations");
      assert.equal(heading, expectedHeading);
      nonRecHeadings[mode] = heading;
    }
    const actResp = waitForGames(page, (p) => p.get("view") === "actionable");
    await page.locator("#view").selectOption("actionable");
    await actResp;
    await page.locator("#filters summary").click();
    const rpgResp = waitForGames(page, (p) => p.get("genre") === "RPG" && p.get("view") === "actionable");
    await page.locator('#genre-tiles button[data-genre="RPG"]').click();
    await rpgResp;
    assert.equal(await page.locator("#view").inputValue(), "actionable");

    // Exact title search for known failure AppID 4000 at 2 GiB RAM, detail visit, Browse games, full reload, clear title -> restores actionable.
    await page.locator("#ram").selectOption("2");
    const ram2 = waitForGames(page, (p) => p.get("ram") === "2");
    await page.locator("#find").click();
    await ram2;
    const removeRpg = waitForGames(page, (p) => p.get("genre") === "");
    await page.locator('#active-filters button[aria-label="Remove genre RPG"]').click();
    await removeRpg;
    await page.locator("#title-query").fill("4000");
    const gmodResp = waitForGames(page, (p) => p.get("title") === "4000" && p.get("view") === "all");
    await page.locator('#title-search button[type="submit"]').click();
    const gmodData = await (await gmodResp).json();
    assert.equal(gmodData.items[0].appid, 4000);
    assert.equal(gmodData.items[0].type, "below");
    const gmodCardVerdict = await page.locator(".game-card .evidence-badge").first().innerText();
    assert.equal(gmodCardVerdict, "Known incompatibility");
    // Open detail page -> Browse games -> full page reload -> clear title -> must restore "actionable".
    await page.locator(".game-card a.card-link").first().click();
    await page.locator(".game-compatibility .evidence-badge").waitFor({ state: "visible" });
    await page.locator("a.back-link").click();
    await page.locator(".game-card").first().waitFor({ state: "visible" });
    assert.equal(await page.locator("#title-query").inputValue(), "4000");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".game-card").first().waitFor({ state: "visible" });
    assert.equal(await page.locator("#title-query").inputValue(), "4000");
    const clearTitle = waitForGames(page, (p) => p.get("title") === "" && p.get("view") === "actionable");
    await page.locator('#active-filters button[aria-label^="Remove title search"]').click();
    await clearTitle;
    assert.equal(await page.locator("#view").inputValue(), "actionable");
    checks.modePreservationAndTitleSearch = {
      passed: true, nonRecommendedHeadings: nonRecHeadings, preservedViewOnGenreClick: "actionable",
      knownFailure4000Verdict: gmodCardVerdict, restoredViewAfterDetailAndReload: "actionable",
    };

    // 7. Multi-preference, year validation, quick-sort, active filter chips, pagination to last page,
    //    detail agreement, back navigation, and CSV / JSON / Discord export agreement.
    await page.locator("#hardware-options > summary").click();
    await page.locator("#ram").selectOption("16");
    const ram16 = waitForGames(page, (p) => p.get("ram") === "16");
    await page.locator("#find").click();
    await ram16;
    await page.locator("#filters summary").click();
    await page.locator("#view").selectOption("best");
    await page.locator("#genre").selectOption("Sandbox");
    await page.locator("#fromYear").fill("2025");
    await page.locator("#toYear").fill("2020");
    await page.locator("#toYear").dispatchEvent("change");
    assert.ok(await page.locator("#ranking-error").isVisible());
    await page.locator("#fromYear").fill("2020");
    await page.locator("#toYear").fill("");
    await page.locator("#toYear").dispatchEvent("change");
    await page.getByRole("checkbox", { name: "RPG", exact: true }).check();
    const prefResp = waitForGames(page, (p) => p.get("genre") === "Sandbox" && p.get("fromYear") === "2020" && p.get("prefer") === "RPG,Building");
    await page.getByRole("checkbox", { name: "Building", exact: true }).check();
    const prefData = await (await prefResp).json();
    await page.locator("#filters summary").click();
    const chips = await page.locator("#active-filters .filter-chip").allInnerTexts();
    assert.ok(chips.some((c) => c.includes("Genre: Sandbox")));
    assert.ok(chips.some((c) => c.includes("Years: From 2020")));
    assert.ok(chips.some((c) => c.includes("Prefer: RPG")));
    assert.ok(chips.some((c) => c.includes("Prefer: Building")));

    // Export CSV, JSON, and Copy for Discord and verify exact agreement across all pages!
    const [csvDownload] = await Promise.all([page.waitForEvent("download"), page.locator("#export-games").click()]);
    const csvRows = parseCsv(await readFile(await csvDownload.path(), "utf8"));
    const [jsonDownload] = await Promise.all([page.waitForEvent("download"), page.locator("#export-json").click()]);
    const jsonExport = JSON.parse(await readFile(await jsonDownload.path(), "utf8"));
    await page.locator("#copy-discord").click();
    const discordCatalogue = await page.evaluate(() => window.__clipboardLog.at(-1));
    const col = (name) => csvRows[0].indexOf(name);
    assert.equal(csvRows.length - 1, prefData.shown);
    assert.equal(jsonExport.total_rows, prefData.shown);
    assert.equal(jsonExport.games.length, prefData.shown);
    assert.deepEqual(csvRows.slice(1).map((r) => Number(r[col("appid")])), jsonExport.games.map((g) => g.appid));
    assert.deepEqual(csvRows.slice(1).map((r) => r[col("verdict_label")]), jsonExport.games.map((g) => g.verdict_label));
    assert.ok(discordCatalogue.length <= 2000);
    assert.ok(discordCatalogue.includes(verdictLabel(prefData.items[0])));

    // Paginate to the last page, open a game, verify card/detail/Discord agreement, and navigate back.
    const lastPageNum = prefData.pages;
    const lastPageResp = waitForGames(page, (p) => p.get("page") === String(lastPageNum));
    await page.locator("#page-number").fill(String(lastPageNum));
    await page.locator('#page-jump button[type="submit"]').click();
    const lastPageData = await (await lastPageResp).json();
    assert.equal(lastPageData.page, lastPageNum);
    const lastFirstCard = page.locator(".game-card").first();
    const lastFirstName = await lastFirstCard.locator("h3").innerText();
    const lastFirstVerdict = await lastFirstCard.locator(".evidence-badge").innerText();
    const lastFirstHref = await lastFirstCard.locator("a.card-link").getAttribute("href");
    const lastFirstAppid = Number(lastFirstHref.split("/").at(-1));
    assert.equal(jsonExport.games[(lastPageNum - 1) * 24].appid, lastFirstAppid);
    assert.equal(jsonExport.games[(lastPageNum - 1) * 24].verdict_label, lastFirstVerdict);

    await lastFirstCard.locator("a.card-link").click();
    await page.locator(".game-compatibility .evidence-badge").waitFor({ state: "visible" });
    assert.equal(await page.locator("h1").innerText(), lastFirstName);
    assert.equal(await page.locator(".game-compatibility .evidence-badge").innerText(), lastFirstVerdict);
    await page.locator(".technical-evidence summary").click();
    assert.ok(await page.locator(".card-evidence").isVisible());
    await page.locator("#copy-game-discord").click();
    const discordDetail = await page.evaluate(() => window.__clipboardLog.at(-1));
    assert.ok(discordDetail.length <= 2000);
    assert.ok(discordDetail.includes(`Verdict: **${lastFirstVerdict}**`));

    // Navigate back and confirm filters, sort, preferences, view, and last page are preserved.
    await page.locator("a.back-link").click();
    await page.locator(".game-card").first().waitFor({ state: "visible" });
    assert.match(await page.locator("#page-status").innerText(), new RegExp(`Page ${lastPageNum} of ${lastPageNum}`));
    assert.equal(await page.locator("#genre").inputValue(), "Sandbox");
    assert.equal(await page.locator("#fromYear").inputValue(), "2020");
    assert.equal(await page.locator("#view").inputValue(), "best");
    checks.preferencesExportsAndBackNav = {
      passed: true, filteredTotal: prefData.shown, lastPage: lastPageNum,
      csvRows: csvRows.length - 1, jsonRows: jsonExport.games.length,
      discordCatalogueLength: discordCatalogue.length, discordDetailLength: discordDetail.length,
      cardDetailExportAgreement: true, backNavigationPreservedPageAndFilters: true,
    };

    // 8. C001 separate customer workflow verification.
    await page.locator("#hardware-options > summary").click();
    await page.locator("#cpu").fill(c001.cpu);
    await page.locator("#gpu").fill(c001.gpu);
    await page.locator("#ram").selectOption(c001.ram);
    await page.locator("#filters summary").click();
    await page.locator("#reset-ranking").click();
    await page.locator("#genre").selectOption("Sandbox");
    await page.locator("#fromYear").fill("2020");
    await page.locator("#fromYear").dispatchEvent("change");
    for (const pref of ["RPG", "Exploration", "Loot", "Crafting"]) {
      await page.getByRole("checkbox", { name: pref, exact: true }).check();
    }
    await page.locator("#filters summary").click();
    const c001Resp = waitForGames(page, (p) => p.get("cpu") === "amd ryzen 5 9600x" && p.get("genre") === "Sandbox" && p.get("fromYear") === "2020");
    await page.locator("#find").click();
    const c001Data = await (await c001Resp).json();
    assert.equal(c001Data.view, "best");
    assert.ok(c001Data.shown > 0);
    assert.ok(c001Data.items.every((g) => g.actionable || g.type === "borderline"));
    checks.c001 = {
      passed: true,
      view: c001Data.view,
      shown: c001Data.shown,
      actionable: c001Data.actionable,
      borderline: c001Data.counts.borderline,
      top5: c001Data.items.slice(0, 5).map((g) => [g.appid, g.name, verdictLabel(g)]),
      zeroUnknownOrFailedInBest: c001Data.items.every((g) => !["unknown", "below", "estimated"].includes(g.type)),
    };

    // 9. C002 separate customer workflow verification (popular, rated, gems, recent 2020+).
    await page.locator("#cpu").fill(c002.cpu);
    await page.locator("#gpu").fill(c002.gpu);
    await page.locator("#ram").selectOption(c002.ram);
    await page.locator("#filters summary").click();
    await page.locator("#genre").selectOption("");
    await page.locator("#reset-ranking").click();
    await page.locator("#filters summary").click();
    const c002Base = waitForGames(page, (p) => p.get("cpu") === "intel core i5-8265u" && p.get("genre") === "" && p.get("sort") === "best");
    await page.locator("#find").click();
    await c002Base;

    const c002Modes = {};
    for (const sort of ["popular", "rated", "gems"]) {
      const resp = waitForGames(page, (p) => p.get("cpu") === "intel core i5-8265u" && p.get("sort") === sort);
      await page.locator(`#quick-sort button[data-sort="${sort}"]`).click();
      const data = await (await resp).json();
      assert.equal(await page.locator("#sort").inputValue(), sort);
      c002Modes[sort] = { shown: data.shown, top5: data.items.slice(0, 5).map((g) => g.appid) };
    }
    await page.locator("#filters summary").click();
    const recentResp = waitForGames(page, (p) => p.get("cpu") === "intel core i5-8265u" && p.get("sort") === "newest" && p.get("fromYear") === "2020");
    await page.locator("#recent-games").click();
    const recentData = await (await recentResp).json();
    await page.locator("#filters summary").click();
    c002Modes.recent2020 = { shown: recentData.shown, top5: recentData.items.slice(0, 5).map((g) => g.appid) };
    const overflowEnd = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.ok(overflowEnd, `${deviceName}: final horizontal overflow`);
    checks.c002 = { passed: true, ...c002Modes, noHorizontalOverflow: overflowEnd };

    return { device: deviceName, viewport: page.viewportSize(), checks };
  } finally {
    await page.close();
  }
}

async function run() {
  const bundle = await verifyBundle();
  const { chromium, devices } = await import("@playwright/test");
  const port = 3097;
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ["--experimental-sqlite", "prototype/server.mjs"], {
    cwd: root, windowsHide: true, stdio: ["ignore", "pipe", "inherit"],
    env: {
      ...process.env, LOWSPEC_HOST: "127.0.0.1", LOWSPEC_PORT: String(port),
      LOWSPEC_EMPTY: "0", LOWSPEC_DB: "", LOWSPEC_RELEASE_DIR: "",
    },
  });
  let browser;
  try {
    const [ready] = await once(server.stdout, "data", { signal: AbortSignal.timeout(30_000) });
    assert.ok(ready.toString().includes(origin));
    browser = await chromium.launch({ executablePath: chromePath() });

    const desktop = await runDeviceSuite(browser, origin, "Desktop Chrome 1440x900", {
      ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 },
    });
    const laptop = await runDeviceSuite(browser, origin, "Desktop 1366x768", {
      ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 },
    });
    const mobile = await runDeviceSuite(browser, origin, "Mobile Pixel 7 390x844", {
      ...devices["Pixel 7"], viewport: { width: 390, height: 844 },
    });
    assert.ok(laptop.checks.initialAndMethod.firstRowVisible, "DESIGN.md requires first catalogue row visible at 1366x768");

    // Also record all 6 C001 title probes via public API for traceability.
    const c001ProbeResults = [];
    for (const appid of c001Probes) {
      const q = new URLSearchParams({ cpu: c001.cpu, gpu: c001.gpu, ram: c001.ram, modernDirectX: "1", appid: String(appid) });
      const game = await (await fetch(`${origin}/api/game?${q}`)).json();
      c001ProbeResults.push({ appid, name: game.name, type: game.type, verdict: verdictLabel(game) });
    }

    return {
      gate: "G4",
      protocol: "Protocol F — scripted browser workflow verification (human comprehension remains open under G0-A01)",
      bundle,
      results: [desktop, laptop, mobile],
      c001Probes: c001ProbeResults,
    };
  } finally {
    server.kill();
    await browser?.close();
  }
}

async function main() {
  const mode = process.argv[2];
  assert.ok([undefined, "--check", "--write"].includes(mode), "Use --check, --write or omit for stdout");
  const report = await run();
  if (mode === "--check") {
    assert.deepEqual(report, JSON.parse(await readFile(output, "utf8")));
    console.log("G4 scripted workflow replay matches frozen evidence.");
  } else if (mode === "--write") {
    await mkdir(new URL(".", output), { recursive: true });
    await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`Wrote G4 workflow evidence to ${fileURLToPath(output)}`);
  } else {
    console.log(JSON.stringify(report, null, 2));
  }
}

if (process.argv[1] && absolutePath(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
