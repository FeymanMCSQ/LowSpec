import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.LOWSPEC_TEST_URL || "http://127.0.0.1:3000";
const emptyURL = process.env.LOWSPEC_EMPTY_TEST_URL || "http://127.0.0.1:3001";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
export default defineConfig({
  testDir: "./prototype/e2e",
  workers: 1,
  timeout: 25_000,
  expect: { timeout: 6_000 },
  reporter: "list",
  use: {
    baseURL, launchOptions: executablePath ? { executablePath } : {},
    screenshot: "only-on-failure", trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    ...(process.env.LOWSPEC_TEST_URL ? [] : [{
      command: "npm run dev -- --demo", url: baseURL, reuseExistingServer: true,
    }]),
    ...(process.env.LOWSPEC_EMPTY_TEST_URL ? [] : [{
      command: "npm run dev", url: emptyURL, reuseExistingServer: true,
      env: { LOWSPEC_PORT: "3001", LOWSPEC_EMPTY: "1" },
    }]),
  ],
});
