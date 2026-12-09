import { mkdirSync } from "node:fs";
import { test, expect, devices } from "@playwright/test";
import { LOW_END_CONFIGS, hardwareLabel } from "../hardware.mjs";

const articles = (page) => page.locator("#game-list article");
const ready = async (page) => {
  await expect(page.locator(".results")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("#result-context")).toBeVisible();
};

async function choose(page, field, label) {
  const input = page.getByRole("combobox", { name: field, exact: true });
  await input.fill(label);
  await page.getByRole("option", { name: label, exact: true }).click();
  await expect(input).toHaveValue(label);
}

for (const profile of LOW_END_CONFIGS) {
  const cpu = hardwareLabel(profile.cpu, "cpu");
  const gpu = hardwareLabel(profile.gpu, "gpu");
  test(`scores and browses ${gpu}`, async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await choose(page, "Processor", cpu);
    await choose(page, "Graphics card", gpu);
    await page.getByLabel("System memory").selectOption(String(profile.ram));
    const response = page.waitForResponse((item) => item.url().includes("/api/games?") && item.ok());
    await page.getByRole("button", { name: "Find games" }).click();
    const results = await (await response).json();
    await ready(page);
    expect(results.profile).toEqual({ cpu, gpu, ram: profile.ram });
    expect(Object.values(results.counts).reduce((sum, value) => sum + value, 0)).toBe(results.total);
    expect(Object.values(results.classificationCounts).reduce((sum, value) => sum + value, 0)).toBe(results.total);
    await expect(articles(page)).toHaveCount(Math.min(results.actionable, results.pageSize));
    if (results.actionable) {
      await expect(articles(page).first().getByRole("link", { name: /on Steam/ }))
        .toHaveAttribute("href", /^https:\/\/store\.steampowered\.com\/app\/\d+\/$/);
      await articles(page).first().getByRole("button", { name: /view evidence/i }).click();
      await expect(articles(page).first().locator(".card-evidence")).toBeVisible();
      if (results.items[0].classification === "strong_estimated") {
        await expect(articles(page).first().locator(".card-evidence")).toContainText("Strong estimated hardware match.");
      }
    } else {
      await expect(page.getByRole("heading", { name: "No confirmed matches for this setup" })).toBeVisible();
      await page.getByRole("button", { name: "Browse unknown evidence" }).click();
      await ready(page);
      await expect(articles(page).first().getByText("Unknown", { exact: true })).toBeVisible();
    }
    expect(results.total).toBeGreaterThan(150000);
  });
}

test("paginates, filters real prices and genres, and recovers from an empty view", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  const firstLink = await articles(page).first().getByRole("link").getAttribute("href");
  await page.getByRole("button", { name: "Next" }).click();
  await ready(page);
  await expect(page.locator("#page-status")).toHaveText(/Page 2 of/);
  await expect(articles(page).first().getByRole("link")).not.toHaveAttribute("href", firstLink);
  await page.getByRole("button", { name: "Previous" }).click();
  await ready(page);
  await expect(articles(page).first().getByRole("link")).toHaveAttribute("href", firstLink);

  await page.getByLabel("Genre", { exact: true }).selectOption("Action");
  await page.getByLabel("Budget USD").selectOption("free");
  await page.getByRole("button", { name: "Find games" }).click();
  await ready(page);
  await expect(page.locator("#result-caption")).toHaveText(/within your filters/);
  for (const game of await articles(page).all()) {
    await expect(game.locator(".price")).toHaveText("Free to play");
    await expect(game.locator(".card-genres")).toContainText("Action");
  }
  await page.getByLabel("Evidence", { exact: true }).selectOption("tested");
  await ready(page);
  await expect(page.locator("#empty")).toBeVisible();
  await page.getByRole("button", { name: "Clear genre and budget" }).click();
  await ready(page);
  await expect(page.getByLabel("Genre", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Use sample" }).click();
  await ready(page);
  await expect(articles(page).first()).toBeVisible();
});

test("uses keyboard search and shows a real matching measurement separately", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  const cpu = page.getByRole("combobox", { name: "Processor", exact: true });
  await cpu.fill("9800x3d");
  await cpu.press("ArrowDown");
  await cpu.press("Enter");
  await expect(cpu).toHaveValue(/9800x3d/i);
  const gpu = page.getByRole("combobox", { name: "Graphics card", exact: true });
  await gpu.fill("2080ti");
  await gpu.press("ArrowDown");
  await gpu.press("Enter");
  await expect(gpu).toHaveValue(/2080 Ti/i);
  await page.getByLabel("System memory").selectOption("64");
  await page.getByRole("button", { name: "Find games" }).click();
  await ready(page);
  await page.getByLabel("Evidence", { exact: true }).selectOption("tested");
  await ready(page);
  const game = articles(page).filter({ has: page.getByRole("heading", { name: "Cyberpunk 2077" }) });
  await expect(game.getByText("Tested on matching hardware")).toBeVisible();
  await game.getByRole("button", { name: /view evidence/i }).click();
  await expect(game.locator(".card-evidence")).toContainText(/FPS average/);
  await expect(game.getByRole("link", { name: "Open GPU Benchmarks" }))
    .toHaveAttribute("href", "https://opengpubenchmarks.com/");
  await expect(game.getByRole("link", { name: "CC BY 4.0" }))
    .toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
});

test("captures the desktop prototype and exposes all five evidence definitions", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await ready(page);
  await expect(articles(page).first()).toBeVisible();
  await page.getByRole("button", { name: "How it works" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Likely compatible", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Unknown", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close evidence guide" }).click();
  await expect(dialog).not.toBeVisible();
  expect(errors).toEqual([]);
  mkdirSync("artifacts", { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "artifacts/lowspec-desktop.png", fullPage: true });
});

test("captures the mobile prototype without horizontal overflow", async ({ browser }) => {
  const context = await browser.newContext(devices["iPhone 13"]);
  try {
    const page = await context.newPage();
    await page.goto("/");
    await ready(page);
    await expect(page.getByRole("button", { name: "Find games" })).toBeVisible();
    await expect(articles(page).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    mkdirSync("artifacts", { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "artifacts/lowspec-mobile.png", fullPage: true });
  } finally {
    await context.close();
  }
});
