import { expect, test } from "@playwright/test";

const emptyURL = process.env.LOWSPEC_EMPTY_TEST_URL || "http://127.0.0.1:3001";

async function openExample(page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toBeVisible();
}

test("typed hardware can browse with the available checks", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Processor" }).fill("Unlisted Example CPU");
  await page.getByRole("combobox", { name: "Graphics card" }).fill("Intel UHD Graphics 610");
  const memory = page.getByLabel("System memory");
  await memory.focus();
  await memory.selectOption("8");
  await page.getByRole("button", { name: "Find games" }).click();
  await expect(page.locator("#hardware-coverage")).toContainText("Processor name isn’t recognised");
  await expect(page.locator("#hardware-coverage")).toContainText("Graphics card identified, with incomplete performance data");
  await expect(page.locator(".game-card")).toHaveCount(0);
  await page.getByRole("button", { name: /Show all .* games/ }).click();
  await expect(page.locator(".game-card").first()).toBeVisible();
});

test("Enter uses the host unless a suggestion was highlighted and never guesses the board", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Processor" }).fill("Intel Processor N100");
  await page.getByLabel("System memory").selectOption("8");
  const gpu = page.getByRole("combobox", { name: "Graphics card" });
  await gpu.fill("Intel UHD Graphics");
  const request = page.waitForRequest(r => r.url().includes("/api/games?") && r.url().includes("gpu="));
  await gpu.press("Enter");
  expect(new URL((await request).url()).searchParams.get("gpu")).toBe("intel uhd graphics 24eu");
  await gpu.fill("amd radeon rx 540");
  await gpu.press("Enter");
  await expect(page.locator("#field-error")).toContainText("variant");
  await gpu.press("ArrowDown");
  const choice = await page.locator("#gpu-list [aria-selected=true]").textContent();
  await gpu.press("Enter");
  await expect(gpu).toHaveValue(choice);
});

test("homepage, hardware selection, evidence and paging", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find Steam games for your PC");
  await expect(page.getByText("Demo catalogue with fictional games", { exact: false })).toBeVisible();
  const cpu = page.getByRole("combobox", { name: "Processor" });
  await cpu.fill("8250u");
  await page.getByRole("option", { name: "Intel Core i5-8250U" }).click();
  const gpu = page.getByRole("combobox", { name: "Graphics card" });
  await gpu.fill("uhd 620");
  await page.getByRole("option", { name: "Intel UHD Graphics 620", exact: true }).click();
  await page.getByLabel("System memory").selectOption("8");
  await page.getByRole("button", { name: "Find games" }).click();
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toBeVisible();
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Browse collections" })
    .getByRole("button", { name: "All shortlist games" })).toBeVisible();
  await page.getByRole("link", { name: "Paper Harbor" }).click();
  await expect(page).toHaveURL(/\/game\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Paper Harbor");
  await page.getByText("Technical evidence", { exact: true }).click();
  await expect(page.getByText("Example requirements", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Browse games/ }).click();
  await expect(page.getByRole("combobox", { name: "Processor" })).toHaveValue("Intel Core i5-8250U");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toHaveCount(0);
  const lastPageGame = page.locator(".card-link").first();
  const lastPagePath = await lastPageGame.getAttribute("href");
  await lastPageGame.click();
  await page.getByRole("link", { name: /Browse games/ }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await expect(page.locator(`.card-link[href="${lastPagePath}"]`)).toBeFocused();
  await page.getByRole("link", { name: "Edit hardware" }).click();
  await expect(page.getByRole("combobox", { name: "Processor" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
});

test("budget and genre filters plus borderline results", async ({ page }) => {
  await openExample(page);
  await expect(page.getByRole("heading", { name: "Garden of Signals" })).toHaveCount(0);
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("Compatibility", { exact: true }).selectOption("borderline");
  await expect(page.getByText("100% is the listed minimum", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Garden of Signals" })).toBeVisible();
  await expect(page.locator(".evidence-badge")).toHaveText("Near minimum");
  await page.getByRole("link", { name: "Garden of Signals" }).click();
  await page.getByText("Technical evidence", { exact: true }).click();
  await expect(page.locator(".card-evidence")).toContainText("Estimated capability");
  await page.getByRole("link", { name: /Browse games/ }).click();
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("Compatibility", { exact: true }).selectOption("actionable");
  await page.getByLabel("Genre", { exact: true }).selectOption("Puzzle");
  await page.getByLabel("Budget").selectOption("free");
  await page.getByRole("button", { name: "Find games" }).click();
  await expect(page.locator(".game-card")).toHaveCount(2);
  await expect(page.locator(".game-card .price")).toHaveText(["Free to play", "Free to play"]);
});

test("a shortlist with no recommendations preserves view mode and requires explicit broadening", async ({ page }) => {
  await page.goto("/");
  const evidence = page.getByLabel("Compatibility", { exact: true });
  await expect(evidence).toBeDisabled();
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toBeVisible();
  await page.getByLabel("System memory").selectOption("2");
  await page.getByRole("button", { name: "Find games" }).click();
  await expect(evidence).toHaveValue("actionable");
  await expect(page.locator(".game-card")).toHaveCount(0);
  await expect(page.getByText("No strong matches for this setup", { exact: false })).toBeVisible();
  await expect(page.getByRole("option", { name: "Tested on matching hardware (0)" })).toBeDisabled();
  await expect(page.getByRole("option", { name: "All evidence (13)" })).toBeAttached();
  const broaden = page.getByRole("button", { name: /Show all 13 games/ });
  await expect(broaden).toBeVisible();
  await broaden.click();
  await expect(evidence).toHaveValue("all");
  await expect(page.locator("#evidence-notice")).toContainText("Showing all evidence");
  await expect(page.locator(".game-card").first()).toBeVisible();
});

test("empty genre or price intersections can be cleared in place", async ({ page }) => {
  await openExample(page);
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("Genre", { exact: true }).selectOption("Puzzle");
  await page.getByLabel("Budget").selectOption("unknown");
  await page.getByRole("button", { name: "Find games" }).click();
  await expect(page.getByRole("heading", { name: "No games match these filters" })).toBeVisible();
  await page.getByRole("button", { name: "Clear genre and budget" }).click();
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toBeVisible();
});

test("recommendation feedback and analytics preference", async ({ page }) => {
  await openExample(page);
  await page.getByRole("link", { name: "Paper Harbor" }).click();
  await page.getByText("Technical evidence", { exact: true }).click();
  await page.getByLabel("Tried this game?").selectOption("played");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.locator(".feedback").getByRole("status")).toHaveText("Feedback sent. Thanks!");
  await page.getByRole("link", { name: /Browse games/ }).click();
  await page.getByRole("button", { name: "Privacy", exact: true }).click();
  await page.getByLabel("Skip visit analytics on this browser").check();
  await page.reload();
  await page.getByRole("button", { name: "Privacy", exact: true }).click();
  await expect(page.getByLabel("Skip visit analytics on this browser")).toBeChecked();
});

test("the homepage and retry stay usable without data", async ({ page, request }) => {
  const api = await request.get(new URL("/api/options", emptyURL).href);
  expect(api.status()).toBe(503);
  const homepage = await page.goto(emptyURL);
  expect(homepage.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Game search unavailable" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Processor" })).toBeDisabled();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { name: "Game search unavailable" })).toBeVisible();
  await page.getByRole("button", { name: "How it works" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("Windows hardware return selects exact parts and runs a requested search", async ({ page }) => {
  const request = "ade2129b03a841c9837d9cdd55fa2f68";
  await page.addInitScript((token) => localStorage.setItem("lowspec-hardware-request", `${token}:${Date.now() + 60000}`), request);
  const report = new URLSearchParams({
    cpu: "Intel(R) Core(TM) i5-8250U CPU @ 1.60GHz",
    gpu: "Intel(R) UHD Graphics 620",
    ramMiB: "8192", request,
  });
  await page.goto(`/#lowspec-hardware?${report}`);
  await expect(page.getByRole("combobox", { name: "Processor" })).toHaveValue("Intel Core i5-8250U");
  await expect(page.getByRole("combobox", { name: "Graphics card" })).toHaveValue("Intel UHD Graphics 620");
  await expect(page.getByLabel("System memory")).toHaveValue("8");
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toBeVisible();
  await expect(page).toHaveURL(/#hardware$/);
});

test("hardware return leaves the graphics choice to the user on a dual-GPU PC", async ({ page }) => {
  const report = new URLSearchParams([
    ["cpu", "Intel Core i5-8250U"], ["gpu", "Intel UHD Graphics 620"],
    ["gpu", "NVIDIA GeForce GTX 1050 2GB"], ["ramMiB", "20480"],
  ]);
  await page.goto(`/#lowspec-hardware?${report}`);
  await expect(page.getByLabel("System memory")).toHaveValue("20");
  await expect(page.getByRole("combobox", { name: "Graphics card" })).toHaveValue("");
  await expect(page.getByRole("button", { name: "Intel UHD Graphics 620" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toHaveCount(0);
  await page.getByRole("button", { name: "Intel UHD Graphics 620" }).click();
  await expect(page.getByRole("combobox", { name: "Graphics card" })).toHaveValue("Intel UHD Graphics 620");
});

test("a DxDiag report fills the form locally and waits for the user to search", async ({ page }) => {
  let searches = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/games") searches++;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Import Windows specs" }).click();
  const file = page.getByLabel("DxDiag report (.txt)");
  await file.setInputFiles({
    name: "other.txt", mimeType: "text/plain", buffer: Buffer.from("Machine name: EXAMPLE"),
  });
  await expect(page.getByText("LowSpec couldn’t read specs", { exact: false })).toBeVisible();
  await file.setInputFiles({
    name: "DxDiag.txt", mimeType: "text/plain",
    buffer: Buffer.from([
      "\uFEFFMachine name: EXAMPLE-PC",
      "Processor: Intel(R) Core(TM) i5-8250U CPU @ 1.60GHz (8 CPUs), ~1.8GHz",
      "Memory: 8192MB RAM",
      "Card name: Intel(R) UHD Graphics 620",
    ].join("\r\n"), "utf16le"),
  });
  await expect(page.getByRole("combobox", { name: "Processor" })).toHaveValue("Intel Core i5-8250U");
  await expect(page.getByRole("combobox", { name: "Graphics card" })).toHaveValue("Intel UHD Graphics 620");
  await expect(page.getByLabel("System memory")).toHaveValue("8");
  expect(searches).toBe(0);
  await page.getByRole("button", { name: "Find games" }).click();
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toBeVisible();
  expect(searches).toBe(1);
});

test("a 12th-generation Intel report resolves the Iris Xe variant from the processor", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Import Windows specs" }).click();
  await page.getByLabel("DxDiag report (.txt)").setInputFiles({
    name: "DxDiag.txt", mimeType: "text/plain",
    buffer: Buffer.from([
      "Processor: 12th Gen Intel(R) Core(TM) i5-1240P (16 CPUs), ~1.7GHz",
      "Memory: 16384MB RAM",
      "Card name: Intel(R) Iris(R) Xe Graphics",
    ].join("\r\n")),
  });
  await expect(page.getByRole("combobox", { name: "Processor" })).toHaveValue("Intel Core i5-1240P");
  await expect(page.getByRole("combobox", { name: "Graphics card" })).toHaveValue("Intel Iris Xe · 80 EU");
  await expect(page.getByLabel("System memory")).toHaveValue("16");
  await page.getByRole("button", { name: "Find games" }).click();
  await expect(page.getByRole("heading", { name: "Game recommendations" })).toBeVisible();
  await expect(page.locator(".game-card").first()).toBeVisible();
});

test("game-page DxDiag dual-GPU import uses resolved labels and copies Discord summary", async ({ page }) => {
  await page.addInitScript(() => {
    window.__copied = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.__copied = text; } },
    });
  });
  await page.goto("/game/1");
  await page.getByRole("button", { name: "Check my PC", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Check this game on your PC" });
  await expect(dialog.getByLabel("Or import a DxDiag text report")).toBeEnabled();
  await dialog.getByLabel("Or import a DxDiag text report").setInputFiles({
    name: "DxDiag.txt", mimeType: "text/plain",
    buffer: Buffer.from([
      "Processor: 12th Gen Intel(R) Core(TM) i5-1240P (16 CPUs), ~1.7GHz",
      "Memory: 16384MB RAM",
      "Card name: Intel(R) Iris(R) Xe Graphics",
      "Card name: NVIDIA GeForce RTX 4060 Laptop GPU",
    ].join("\r\n")),
  });
  await expect(dialog.getByRole("button", { name: "Intel Iris Xe · 80 EU", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Intel Iris Xe · 80 EU", exact: true }).click();
  await dialog.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const verdict = await page.locator(".game-compatibility .evidence-badge").innerText();
  await page.getByRole("button", { name: "Copy for Discord", exact: true }).click();
  await expect(page.locator(".copy-status")).toHaveText("Copied for Discord.");
  const copied = await page.evaluate(() => window.__copied);
  expect(copied.length).toBeLessThanOrEqual(2000);
  expect(copied).toContain(`Verdict: **${verdict}**`);
});

test("non-recommended compatibility views use mode-specific headings and never say Game recommendations", async ({ page }) => {
  await openExample(page);
  await expect(page.locator(".game-card .card-checks")).toHaveCount(0);
  await page.getByText("Filters", { exact: true }).click();
  const view = page.getByLabel("Compatibility", { exact: true });
  await view.selectOption("unknown");
  await expect(page.locator("#results-title")).toHaveText("Compatibility unknown");
  await expect(page.locator("#results-title")).not.toHaveText("Game recommendations");
  await expect(page.locator(".game-card .card-checks").first()).toBeVisible();
  await page.locator(".game-card .card-link").first().click();
  await expect(page.locator(".component-summary li")).toHaveCount(3);
  await expect(page.locator(".component-summary")).toContainText("CPU");
  await expect(page.locator(".component-summary")).toContainText("Graphics");
  await expect(page.locator(".component-summary")).toContainText("Memory");
  await page.getByRole("link", { name: "Browse games", exact: true }).click();
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("System memory").selectOption("2");
  await page.getByRole("button", { name: "Find games" }).click();
  await view.selectOption("below");
  await expect(page.locator("#results-title")).toHaveText("Below stated minimum");
  await expect(page.locator("#results-title")).not.toHaveText("Game recommendations");
});

test("shared hardware URL preset links load specs and results without crashing", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  await page.goto("/?cpu=intel%20core%20i5-8250u&gpu=intel%20uhd%20graphics%20620&ram=16&from=qa-uhd620");
  await expect(page.getByRole("combobox", { name: "Processor" })).toHaveValue("Intel Core i5-8250U");
  await expect(page.getByRole("combobox", { name: "Graphics card" })).toHaveValue("Intel UHD Graphics 620");
  await expect(page.getByLabel("System memory")).toHaveValue("16");
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
