import { defineConfig, devices } from "@playwright/test";

const publicURL = process.env.LOWSPEC_PARITY_PUBLIC_URL || "http://127.0.0.1:3040";
const privateURL = "http://127.0.0.1:3041";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const server = "node --experimental-sqlite prototype/server.mjs";
const baseEnv = { LOWSPEC_HOST: "127.0.0.1", LOWSPEC_DB: "", LOWSPEC_EMPTY: "0", ANALYTICS_SAMPLE_RATE: "0" };

export default defineConfig({
  testDir: "./prototype/parity",
  workers: 1,
  timeout: 180000,
  expect: { timeout: 45000 },
  reporter: "list",
  use: { baseURL: publicURL, launchOptions: executablePath ? { executablePath } : {} },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
  webServer: [
    ...(process.env.LOWSPEC_PARITY_PUBLIC_URL ? [] : [{
      command: server, url: publicURL, env: { ...baseEnv, LOWSPEC_PORT: "3040" },
    }]),
    { command: `${server} --private-preview`, url: privateURL, env: { ...baseEnv, LOWSPEC_PORT: "3041" } },
  ],
});
