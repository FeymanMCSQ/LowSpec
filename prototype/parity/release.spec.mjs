import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { parseCsv } from "../../tests/helpers/csv.mjs";
import { expect, test } from "@playwright/test";

const privateURL = "http://127.0.0.1:3041";
const featuredGenres = ["Action", "RPG", "Strategy", "Simulation", "Adventure", "Puzzle", "Racing", "Horror"];
const profile = {
  cpu: "12th Gen Intel(R) Core(TM) i5-1240P",
  gpu: "Intel(R) Iris(R) Xe Graphics",
  ram: "16",
  modernDirectX: "1",
};

async function readApi(request, origin, path, params) {
  const url = new URL(path, origin);
  url.search = new URLSearchParams(params);
  const response = await request.get(url.href);
  expect(response.status(), url.href).toBe(200);
  return response.json();
}

test("public and private APIs agree on shared titles, hardware and evidence", async ({ request, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "API comparison is viewport independent");
  const compare = async (path, params) => Promise.all([
    readApi(request, baseURL, path, params),
    readApi(request, privateURL, path, params),
  ]);

  const [publicOptions, privateOptions] = await compare("/api/options");
  expect(publicOptions).toMatchObject({ completeCatalogue: true, gameMetadata: true, readOnly: true, privatePreview: false });
  expect(privateOptions).toMatchObject({ completeCatalogue: true, gameMetadata: true, readOnly: false, privatePreview: true });
  expect(publicOptions).toEqual({ ...privateOptions, privatePreview: false, readOnly: true });
  const featured = publicOptions.genreCollections.filter(({ featured }) => featured);
  expect(featured.map(({ genre }) => genre)).toEqual(featuredGenres);
  expect(publicOptions.genres).toEqual(expect.arrayContaining(featuredGenres));
  expect(publicOptions.genres).toEqual(expect.arrayContaining(["Cooking", "Farming", "Tower Defence", "Visual Novel", "Crafting"]));
  expect(publicOptions.cpus.length).toBeGreaterThan(1000);
  expect(publicOptions.gpus.length).toBeGreaterThan(500);
  const covers = featured.map(({ headerImage }) => headerImage);
  expect(new Set(covers).size).toBe(featuredGenres.length);
  for (const cover of covers) expect(cover).toMatch(/^https:\/\/[^/]+\.steamstatic\.com\//);

  for (const query of [
    { browse: "1" },
    { browse: "1", budget: "free", genre: "Indie", page: "2" },
    { browse: "1", genre: "Puzzle", sort: "rated" },
    { browse: "1", fromYear: "2020", toYear: "2023", sort: "newest" },
    { ...profile, genre: "Sandbox", prefer: "RPG,Building", view: "best" },
    { ...profile, fromYear: "2020", sort: "popular", view: "best" },
    { ...profile, sort: "gems", view: "best" },
    { browse: "1", genre: "Horror", title: "1454400" },
    { browse: "1", genre: "Horror", title: "698780" },
    { browse: "1", genre: "Visual Novel", title: "698780" },
    { ...profile, genre: "Horror", view: "best" },
    { ...profile, cpu: "Intel Processor N100", gpu: "Unlisted Example Graphics", view: "all", title: "413150" },
    { ...profile, view: "best" },
    { ...profile, view: "borderline", budget: "10", genre: "Indie", page: "2" },
    { ...profile, view: "all", page: "999999" },
    { ...profile, view: "all", title: "Stardew Valley" },
  ]) {
    const [publicGames, privateGames] = await compare("/api/games", query);
    expect(publicGames, JSON.stringify(query)).toEqual(privateGames);
    if (query.view === "best") {
      expect(publicGames.profile.gpu).toContain("80 EU");
      expect(publicGames.counts.likely).toBeGreaterThan(0);
      expect(publicGames.counts.borderline).toBeGreaterThan(0);
    }
    if (query.title === "Stardew Valley") expect(publicGames.items[0].appid).toBe(413150);
    if (query.page === "999999") expect(publicGames.page).toBe(publicGames.pages);
    if (query.browse && query.budget === "free") {
      expect(publicGames.page).toBe(2);
      expect(publicGames.items.every(({ priceCents, genres }) => priceCents === 0 && genres.includes("Indie"))).toBe(true);
    }
    if (query.genre === "Puzzle") {
      const items = publicGames.items;
      expect(items.length).toBeGreaterThan(0);
      expect(items.every(({ tags, genres }) => genres.includes("Puzzle") ||
        tags.some((tag) => ["Puzzle", "Puzzle-Platformer", "Logic", "Sokoban"].includes(tag)))).toBe(true);
      const quality = items.map(({ reviews }) => (reviews.positive + 30) / (reviews.total + 50));
      expect(quality).toEqual([...quality].sort((a, b) => b - a));
    }
    if (query.genre === "Horror" && !query.title) {
      const items = publicGames.items;
      expect(items.some(({ actionable }) => actionable)).toBe(true);
      expect(items.every(({ tags }) => tags.some((tag) => /horror/i.test(tag)))).toBe(true);
      // Best Match blends suitability and reviews across eligible tiers.
      expect(items.every(game => game.actionable || game.type === "borderline")).toBe(true);
    }
    if (query.title === "1454400") expect(publicGames.total).toBe(0);
    if (query.title === "698780") expect(publicGames.items[0]?.appid).toBe(698780);
    if (query.cpu === "Intel Processor N100") {
      expect(publicGames.profile.hardwareCoverage).toEqual({ cpu: "estimated", gpu: "unrecognised" });
      expect(publicGames.items[0]?.appid).toBe(413150);
    }
  }

  for (const appid of [413150, 105600, 773620]) {
    const [publicGame, privateGame] = await compare("/api/game", { ...profile, appid });
    const { publisherMinimum, unresolvedFields, readOnly, ...shared } = privateGame;
    expect(publicGame).toEqual({ ...shared, readOnly: true });
    expect(readOnly).toBe(false);
    if (appid === 413150) {
      expect(publisherMinimum).toMatch(/2 ghz/i);
      expect(publicGame.headerImage).toMatch(/^https:\/\/[^/]+\.steamstatic\.com\//);
      expect(publicGame.reviews.total).toBeGreaterThan(0);
      expect(publicGame.screenshots.length).toBeGreaterThan(0);
    }
    if (appid === 773620) {
      expect(publicGame.headerImage).toBeNull();
      expect(publicGame.screenshots).toEqual([]);
    }
  }
  const catalogue = (await compare("/api/games", { browse: "1" }))[0];
  for (const item of catalogue.items.slice(0, 20)) {
    const [publicGame, privateGame] = await compare("/api/game", { appid: item.appid });
    const { publisherMinimum, unresolvedFields, ...shared } = privateGame;
    expect(publicGame).toEqual({ ...shared, readOnly: true });
    expect(publicGame.headerImage).toBe(item.headerImage);
    expect(publicGame.reviews).toEqual(item.reviews);
    expect(publicGame.name).toBe(item.name);
  }
  const [cyberpunk, privateCyberpunk] = await compare("/api/game", { appid: 1091500 });
  expect(cyberpunk.description).toContain("Night City");
  expect(cyberpunk.descriptionSource).toContain("store.steampowered.com");
  expect(privateCyberpunk.description).toBe(cyberpunk.description);
  expect((await request.get(`${baseURL}/api/feedback`)).status()).toBe(404);
  expect((await request.get(`${privateURL}/api/feedback`)).status()).toBe(405);
});

test("game-page hardware setup persists through new tabs and return navigation", async ({ page, context, baseURL, isMobile }) => {
  await page.goto("/game/1091500");
  await expect(page.locator(".game-description")).toContainText("Night City");
  await page.getByRole("button", { name: "Check my PC", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Check this game on your PC" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Processor", exact: true })).toBeEnabled();
  await dialog.getByRole("combobox", { name: "Processor", exact: true }).press("Tab");
  const [memoryDownload] = await Promise.all([
    page.waitForEvent("download"), dialog.getByRole("button", { name: "Export memory list as CSV", exact: true }).click(),
  ]);
  expect(memoryDownload.suggestedFilename()).toBe("lowspec-memory.csv");
  expect(parseCsv(await readFile(await memoryDownload.path(), "utf8")).slice(1).map(([ram]) => ram)).toContain("16");
  const processor = dialog.getByRole("combobox", { name: "Processor", exact: true });
  await processor.fill("Intel Core");
  const firstOption = dialog.getByRole("listbox", { name: "Processor models", exact: true }).getByRole("option").first();
  await firstOption.dispatchEvent("pointerdown", { pointerType: "touch" });
  await expect(processor).toHaveValue("Intel Core");
  await firstOption.dispatchEvent("pointercancel", { pointerType: "touch" });
  await expect(processor).toHaveValue("Intel Core");
  const optionName = await firstOption.textContent();
  if (isMobile) await firstOption.tap();
  else await firstOption.click();
  await expect(processor).toHaveValue(optionName);
  await dialog.getByRole("combobox", { name: "Processor", exact: true }).fill("Intel Core i7-13700K");
  await dialog.getByRole("combobox", { name: "Graphics card", exact: true }).fill("GeForce RTX 4060");
  await dialog.getByLabel("System memory", { exact: true }).selectOption("32");
  await dialog.getByRole("button", { name: "Check compatibility" }).click();
  await expect(dialog.locator("#picker-error")).toContainText("variant");
  await dialog.getByRole("option", { name: "NVIDIA GeForce RTX 4060 · desktop", exact: true }).click();
  await dialog.getByRole("button", { name: "Check compatibility" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".game-specs")).toContainText("13700K");
  await expect(page.locator(".game-specs")).toContainText("4060");
  await expect(page.locator(".game-specs")).toContainText("32 GiB");
  await expect(page.locator(".game-compatibility .evidence-badge")).toBeVisible();
  const other = await context.newPage();
  await other.goto(new URL("/game/413150", baseURL).href);
  await expect(other.locator(".game-specs")).toContainText("13700K");
  await other.getByRole("link", { name: "Browse games", exact: true }).click();
  await expect(other.locator("#result-context")).toContainText("13700K");
  await expect(other.locator("#result-context")).toContainText("32 GiB");
  await other.reload();
  await expect(other.locator("#result-context")).toContainText("13700K");
  const titleSearch = other.getByRole("searchbox", { name: "Check a game" });
  await titleSearch.fill("Cyberpunk 2077");
  await titleSearch.press("Enter");
  await other.locator(".game-card").getByRole("link", { name: "Cyberpunk 2077", exact: true }).click();
  await other.getByRole("button", { name: "Change specs", exact: true }).click();
  await other.getByRole("dialog").getByLabel("System memory", { exact: true }).selectOption("16");
  await other.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(other.getByRole("dialog")).not.toBeVisible();
  await expect(page.locator(".game-specs")).toContainText("16 GiB");
  await other.getByRole("link", { name: "Browse games", exact: true }).click();
  await expect(titleSearch).toHaveValue("Cyberpunk 2077");
  await expect(other.locator("#result-context")).toContainText("16 GiB");
  await other.close();
});

async function decodeVisible(page) {
  await page.locator("main img").evaluateAll(async (images) => {
    const visible = images.filter((image) => {
      const bounds = image.getBoundingClientRect();
      return bounds.top < innerHeight && bounds.bottom > 0 && bounds.left < innerWidth && bounds.right > 0;
    });
    await Promise.race([
      Promise.all(visible.map((image) => image.decode().catch(() => {}))),
      new Promise((resolve) => setTimeout(resolve, 12000)),
    ]);
  });
}

async function confirmArtwork(locator) {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator).toHaveAttribute("src", /^https:\/\/[^/]+\.steamstatic\.com\//);
  await expect.poll(() => locator.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
}

test("matching catalogue and game pages render on desktop and mobile", async ({ browser, baseURL }, testInfo) => {
  const outcomes = [];
  for (const [environment, origin] of [["public", baseURL], ["private", privateURL]]) {
    const { viewport, isMobile, hasTouch, deviceScaleFactor } = testInfo.project.use;
    const page = await browser.newPage({ viewport, isMobile, hasTouch, deviceScaleFactor });
    try {
      if (!process.env.LOWSPEC_PARITY_PUBLIC_URL) {
        // The local gate tests image wiring and decoding independently of CDN availability.
        await page.route("https://*.steamstatic.com/**", (route) => route.fulfill({
          path: "prototype/public/assets/desk.webp", contentType: "image/webp",
        }));
      }
      await page.goto(origin);
      const cards = page.locator(".game-card");
      await expect(cards).toHaveCount(24);
      await expect(page.locator(".game-card .evidence-badge")).toHaveCount(0);
      const anonymousTitles = await cards.locator("h3").allTextContents();
      await confirmArtwork(cards.first().locator("img"));
      const screenshotDir = environment === "public" && process.env.LOWSPEC_PARITY_SCREENSHOTS;
      if (screenshotDir) {
        await mkdir(screenshotDir, { recursive: true });
        await page.evaluate(() => window.scrollTo(0, 0));
        await decodeVisible(page);
        await page.screenshot({ path: join(screenshotDir, `${testInfo.project.name}-home.png`), animations: "disabled" });
      }
      await page.getByRole("link", { name: "Browse games", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Browse games", exact: true })).toBeInViewport();
      await expect(page.getByRole("navigation", { name: "Browse collections" })).toBeVisible();
      const genreShelf = page.getByRole("region", { name: "Browse by genre" });
      await expect(genreShelf.locator(".genre-label")).toHaveText(featuredGenres);
      await expect(genreShelf.locator(".genre-tiles").getByRole("button")).toHaveCount(featuredGenres.length);
      const moreGenres = genreShelf.getByText("More genres", { exact: true });
      await moreGenres.click();
      await genreShelf.getByRole("button", { name: "Cooking", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Cooking games" })).toBeVisible();
      await page.getByRole("navigation", { name: "Browse collections" }).getByRole("button", { name: "All games" }).click();
      await expect(cards.locator("h3")).toHaveText(anonymousTitles);
      await page.locator("#filters summary").click();
      await page.getByRole("checkbox", { name: "Sandbox", exact: true }).check();
      await page.getByRole("checkbox", { name: "RPG", exact: true }).check();
      await expect(page.locator("#filter-label")).toHaveText("Filters (1)");
      await page.getByLabel("Sort by").selectOption("newest");
      await expect(page.locator("#filter-label")).toHaveText("Filters (2)");
      await page.locator("#reset-ranking").click();
      await expect(cards.locator("h3")).toHaveText(anonymousTitles);
      await page.locator("#filters summary").click();
      await confirmArtwork(genreShelf.getByRole("button", { name: "Horror" }).locator("img"));
      if (testInfo.project.name === "desktop") {
        const spotlight = page.locator("#spotlight");
        await expect(spotlight).toBeVisible();
        const firstPick = await spotlight.getAttribute("href");
        await page.reload({ waitUntil: "domcontentloaded" });
        await expect(spotlight).toBeVisible();
        const secondPick = await spotlight.getAttribute("href");
        expect(secondPick).not.toBe(firstPick);
        const cardLinks = await cards.locator("a.card-link").evaluateAll((links) =>
          links.slice(6).map((link) => link.getAttribute("href")));
        expect(cardLinks).toContain(secondPick);
        expect(await cards.locator("h3").allTextContents()).toEqual(anonymousTitles);
        await spotlight.click();
        await expect(page).toHaveURL(new URL(secondPick, origin).href);
        await page.getByRole("link", { name: /Browse games/ }).click();
        await expect(spotlight).toHaveAttribute("href", secondPick);
        await expect(spotlight).toBeFocused();
        const nextFeature = page.getByRole("button", { name: "Another game", exact: true });
        await nextFeature.click();
        await expect(spotlight).not.toHaveAttribute("href", secondPick);
        await expect(nextFeature).toBeFocused();
      }
      const setup = page.locator("#hardware-options");
      await expect(setup).not.toHaveAttribute("open", "");
      await page.getByRole("link", { name: "Add your specs", exact: true }).click();
      await expect(setup).toHaveAttribute("open", "");
      await page.getByRole("combobox", { name: "Processor" }).fill("n100");
      await expect(page.getByRole("option", { name: "Intel N100", exact: true })).toBeVisible();
      await page.getByRole("combobox", { name: "Graphics card" }).fill("4060 laptop");
      await expect(page.getByRole("option", { name: /RTX 4060 Laptop GPU/i }).first()).toBeVisible();
      await page.getByRole("combobox", { name: "Processor" }).fill("1240p");
      await page.getByRole("option", { name: "Intel Core i5-1240P", exact: true }).click();
      await page.getByRole("combobox", { name: "Graphics card" }).fill("iris xe");
      await page.getByRole("option", { name: "Intel Iris Xe · 80 EU", exact: true }).click();
      await page.getByLabel("System memory").selectOption("16");
      await page.getByRole("button", { name: "Find games", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Best for your PC" })).toBeVisible();
      await expect(cards.locator(".evidence-badge")).toHaveText(Array(24).fill(/^(Likely playable|Playable with tweaks|Strong match)$/));
      await expect(cards.first().locator(".rating strong")).toHaveText(/\d+%/);
      const counts = await page.locator("#result-caption").textContent();
      const recommendedTitles = await cards.locator("h3").allTextContents();
      const columns = await page.locator("#game-list").evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
      const design = await page.evaluate(() => {
        const tokens = getComputedStyle(document.documentElement);
        return ["--background", "--accent", "--heading"].map((name) => tokens.getPropertyValue(name).trim());
      });
      expect(columns).toBe(viewport.width <= 700 ? 2 : viewport.width <= 1050 ? 3 : 4);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);

      if (screenshotDir) {
        if (await setup.getAttribute("open") !== null) await setup.locator("summary").first().click();
        await page.evaluate(() => window.scrollTo(0, 0));
        await decodeVisible(page);
        await page.screenshot({ path: join(screenshotDir, `${testInfo.project.name}-catalogue.png`), animations: "disabled" });
      }

      const horror = genreShelf.getByRole("button", { name: "Horror" });
      const horrorSearch = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/games" && url.searchParams.get("genre") === "Horror";
      });
      await horror.click();
      const horrorGames = await (await horrorSearch).json();
      await expect(page.getByRole("heading", { name: "Horror games" })).toBeVisible();
      await expect(horror).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#result-context")).toContainText("Intel Core i5-1240P");
      await expect(page.locator("#result-context")).toContainText("Intel Iris Xe · 80 EU");
      await expect(cards.locator("h3")).toHaveText(horrorGames.items.map(({ name }) => name));
      const horrorGame = cards.first().getByRole("link");
      await horrorGame.click();
      await expect(page.locator(".game-compatibility .evidence-badge")).toBeVisible();
      await page.getByRole("link", { name: /Browse games/ }).click();
      await expect(horror).toHaveAttribute("aria-pressed", "true");
      await expect(horrorGame).toBeFocused();

      await page.getByRole("navigation", { name: "Browse collections" }).getByRole("button", { name: "Indie", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Indie games" })).toBeVisible();
      const titleSearch = page.getByRole("searchbox", { name: "Check a game" });
      await titleSearch.fill("Stardew Valley");
      await titleSearch.press("Enter");
      const card = cards.getByRole("link", { name: "Stardew Valley", exact: true });
      await expect(card).toBeVisible();
      await card.click();
      await expect(page).toHaveURL(/\/game\/413150$/);
      await expect(page.getByRole("heading", { name: "Stardew Valley", level: 1 })).toBeVisible();
      await expect(page.locator(".game-compatibility .evidence-badge")).toHaveText("Likely playable");
      await expect(page.locator(".game-description")).toContainText("Stardew Valley");
      const rating = await page.locator(".detail-rating").textContent();
      await expect(page.locator(".review-caption")).toContainText("Steam reviews");
      await confirmArtwork(page.locator(".detail-hero > .artwork img"));
      const thumb = page.getByRole("button", { name: "Enlarge Stardew Valley gameplay screenshot 1", exact: true });
      await thumb.scrollIntoViewIfNeeded();
      await confirmArtwork(thumb.locator("img"));
      await thumb.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("button", { name: "Close screenshot", exact: true }).click();
      await page.getByText("Technical evidence", { exact: true }).click();
      const sourceText = page.getByText("Publisher minimum requirements", { exact: true });
      if (environment === "private") await expect(sourceText).toBeVisible();
      else await expect(sourceText).toHaveCount(0);
      await page.getByText("Technical evidence", { exact: true }).click();
      if (screenshotDir) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await decodeVisible(page);
        await page.screenshot({ path: join(screenshotDir, `${testInfo.project.name}-game.png`), animations: "disabled" });
      }

      await page.getByRole("link", { name: /Browse games/ }).click();
      await expect(titleSearch).toHaveValue("Stardew Valley");
      await expect(card).toBeFocused();
      await page.getByText("Filters (1)", { exact: true }).click();
      await expect(page.getByLabel("Genre", { exact: true })).toHaveValue("Indie");
      const [download] = await Promise.all([
        page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV", exact: true }).click(),
      ]);
      const exportCsv = await readFile(await download.path(), "utf8");
      const csvRows = parseCsv(exportCsv);
      expect(csvRows).toHaveLength(2);
      expect(csvRows[1][csvRows[0].indexOf("appid")]).toBe("413150");
      expect(csvRows[1][csvRows[0].indexOf("selected_ram_gib")]).toBe("16");
      outcomes.push({ anonymousTitles, recommendedTitles, counts, columns, design, rating, exportCsv });
    } finally {
      await page.close();
    }
  }
  expect(outcomes[0]).toEqual(outcomes[1]);
});

test("non-recommended headings and viewBeforeTitle round-trip survive navigation and reload", async ({ page, baseURL }) => {
  await page.route("https://*.steamstatic.com/**", (route) => route.fulfill({
    path: "prototype/public/assets/desk.webp", contentType: "image/webp",
  }));
  await page.goto(baseURL);
  await page.getByRole("link", { name: "Add your specs", exact: true }).click();
  await page.getByRole("combobox", { name: "Processor" }).fill("1240p");
  await page.getByRole("option", { name: "Intel Core i5-1240P", exact: true }).click();
  await page.getByRole("combobox", { name: "Graphics card" }).fill("iris xe");
  await page.getByRole("option", { name: "Intel Iris Xe · 80 EU", exact: true }).click();
  await page.getByLabel("System memory").selectOption("16");
  await page.getByRole("button", { name: "Find games", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Best for your PC" })).toBeVisible();

  await page.locator("#filters summary").click();
  const view = page.getByLabel("Compatibility", { exact: true });
  for (const [mode, heading] of [
    ["unknown", "Uncertain or unassessed"],
    ["below", "Known incompatibilities"],
    ["estimated", "Below estimated requirements"],
  ]) {
    await view.selectOption(mode);
    await expect(page.locator("#results-title")).toHaveText(heading);
    await expect(page.locator("#results-title")).not.toHaveText("Game recommendations");
  }

  await view.selectOption("actionable");
  await expect(page.locator("#results-title")).toHaveText("Game recommendations");
  await page.locator("#filters summary").click();

  const titleSearch = page.getByRole("searchbox", { name: "Check a game" });
  await titleSearch.fill("Stardew Valley");
  await titleSearch.press("Enter");
  await expect(page.locator("#results-title")).toHaveText("Search results");
  await page.locator(".game-card").getByRole("link", { name: "Stardew Valley", exact: true }).click();
  await expect(page).toHaveURL(/\/game\/413150$/);

  await page.getByRole("link", { name: "Browse games", exact: true }).click();
  await expect(titleSearch).toHaveValue("Stardew Valley");
  await page.reload();
  await expect(titleSearch).toHaveValue("Stardew Valley");

  await page.locator('#active-filters button[aria-label^="Remove title search"]').click();
  await expect(view).toHaveValue("actionable");
  await expect(page.locator("#results-title")).toHaveText("Game recommendations");
});
