import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { parseCsv } from "../../tests/helpers/csv.mjs";

test("CSV downloads include every matching game and the complete hardware lists", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByRole("heading", { name: "Paper Harbor" })).toBeVisible();
  const options = await (await request.get("/api/options")).json();
  for (const [label, kind, filename] of [["CPU", "cpus", "cpus"], ["GPU", "gpus", "gpus"], ["memory", "ram", "memory"]]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: `Export ${label} list as CSV`, exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`lowspec-${filename}.csv`);
    const rows = parseCsv(await readFile(await download.path(), "utf8"));
    expect(rows).toHaveLength(options[kind].length + 1);
  }
  const exportButton = page.getByRole("button", { name: "Export CSV", exact: true });
  await page.route("**/api/games?**", (route) => new URL(route.request().url()).searchParams.get("format") === "csv"
    ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"Please retry the export."}' }) : route.continue());
  await exportButton.click();
  await expect(page.locator("#export-status")).toHaveText("Please retry the export.");
  await expect(exportButton).toBeEnabled();
  await page.unroute("**/api/games?**");
  const downloadRows = async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()]);
    return parseCsv(await readFile(await download.path(), "utf8"));
  };
  const all = await downloadRows();
  expect(all).toHaveLength(11); // Ten recommended titles span two ordinary result pages.
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("Genre", { exact: true }).selectOption("Puzzle");
  await page.getByLabel("Budget").selectOption("free");
  await expect(page.locator(".game-card")).toHaveCount(2);
  const filtered = await downloadRows();
  expect(filtered).toHaveLength(3);
  const field = (name) => filtered[0].indexOf(name);
  expect(filtered.slice(1).map((row) => row[field("price_usd")])).toEqual(["0.00", "0.00"]);
  expect(filtered.slice(1).map((row) => row[field("genre_filter")])).toEqual(["Puzzle", "Puzzle"]);
  await expect(page.getByRole("combobox", { name: "Processor", exact: true })).toHaveValue("Intel Core i5-8250U");
});
