import { expect, test } from "@playwright/test";

test("game page surfaces matching hero video proof and saves player playability reports", async ({ page }) => {
  await page.route("**/data/community-tests.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        contributors: [],
        games: {
          "1": [
            {
              creatorId: "lowest-end-gaming",
              creator: "Lowest-end gaming",
              channelUrl: "https://www.youtube.com/@Lowestendgaming",
              outcome: "playable",
              gpu: "intel uhd graphics 620",
              gpuLabel: "Intel UHD 620",
              cpu: "intel core i5-8265u",
              cpuLabel: "Intel Core i5-8265U",
              ramGb: 16,
              ramNote: "16 GB dual-channel DDR4",
              videoUrl: "https://youtu.be/KxxqIidgZio",
              videoTitle: "Demo UHD 620 Test",
            },
          ],
        },
      }),
    })
  );

  await page.addInitScript(() => {
    localStorage.setItem(
      "lowspec-selected-profile",
      JSON.stringify({
        hardware: {
          cpu: "intel core i5-8250u",
          gpu: "intel uhd graphics 620",
          ram: 8,
          modernDirectX: true,
        },
        isSample: false,
      })
    );
  });

  await page.goto("/game/1");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Hero video-tested callout appears directly inside Your PC section for UHD 620
  const callout = page.locator(".video-verdict-callout");
  await expect(callout).toBeVisible();
  await expect(callout).toContainText(/Video-tested on Intel UHD 620/i);
  await expect(callout).toContainText(/Lowest-end gaming/i);

  // ProtonDB-style community playability report section sits cleanly below hero with no overlap
  const reportsSection = page.locator(".player-reports");
  await expect(reportsSection).toBeVisible();
  const overviewBox = await page.locator(".game-overview").boundingBox();
  const reportsBox = await reportsSection.boundingBox();
  expect(overviewBox).not.toBeNull();
  expect(reportsBox).not.toBeNull();
  expect(reportsBox.y).toBeGreaterThanOrEqual(overviewBox.y + overviewBox.height - 1);

  // Form is open by default so visitors see inputs immediately
  await expect(reportsSection.locator("#report-gpu")).toBeVisible();
  await expect(reportsSection.locator("#report-gpu")).toHaveValue(/intel uhd graphics 620/i);
  await reportsSection.getByLabel(/Runs well/i).check();
  await reportsSection.locator("#report-channel").selectOption("dual");
  await reportsSection.locator("#report-res").selectOption("720p");
  await reportsSection.locator("#report-preset").selectOption("low");
  await reportsSection.locator("#report-note").fill("Playwright E2E test report at 720p Low.");

  await reportsSection.getByRole("button", { name: "Submit report" }).click();
  await expect(reportsSection).toContainText("Thanks! Your test report is live above.");
  await expect(reportsSection.locator(".player-report-card").first()).toContainText("Playwright E2E test report at 720p Low.");
  await expect(page.locator(".player-reports-hero-pill")).toBeVisible();
});
