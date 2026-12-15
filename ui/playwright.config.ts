import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests of the built pages against the made-up backend (src/mocks), never the
 * real one: `npm run e2e`. Locally `PW_CHANNEL=msedge` uses the installed Edge instead of
 * Playwright's own Chromium (`npx playwright install chromium`).
 */
const PORT = 5180;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 860 },
        channel: process.env.PW_CHANNEL,
      },
    },
  ],
  webServer: {
    // Always the made-up backend: `--mode mock` (vite.config.ts), never a proxy to a real one.
    command: `npx vite --mode mock --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
