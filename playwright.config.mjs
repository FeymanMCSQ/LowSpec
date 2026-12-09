import { defineConfig } from "@playwright/test";

const baseURL = process.env.LOWSPEC_TEST_URL || "http://127.0.0.1:3000";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
export default defineConfig({
  testDir: "./prototype/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 12_000 },
  reporter: "list",
  use: {
    baseURL, viewport: { width: 1440, height: 1060 },
    launchOptions: executablePath ? { executablePath } : {},
    screenshot: "only-on-failure", trace: "retain-on-failure",
  },
  webServer: {
    command: "npm start",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 45_000,
  },
});
