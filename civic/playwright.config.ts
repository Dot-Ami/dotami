import path from "node:path";

import { defineConfig } from "@playwright/test";

/**
 * Browser tests run the production build (dev mode hides production-only failures such as a
 * content-security-policy that blocks the page's own scripts). Port 3201, so a running `npm run
 * dev` or `npm start` on 3200 is never the server under test.
 *
 * PLAYWRIGHT_CHROMIUM_EXECUTABLE points at an already-installed Chromium where `npx playwright
 * install` isn't possible (a sandbox, an offline machine); leave it unset everywhere else.
 */
const PORT = 3201;
/** The invented records of tests/helpers/invented-records.ts, never the real ones, and one fixed day. */
const DATABASE = path.join(__dirname, "test-results", "invented", "invented.db");

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // Safe side by side: the server only reads, and each test has its own browser storage.
  fullyParallel: true,
  workers: 3,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  webServer: {
    command: `node --no-warnings e2e/invented-database.ts && node scripts/next.mjs build && node scripts/next.mjs start -H 127.0.0.1 -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    env: { CIVIC_DB: DATABASE, CIVIC_TODAY: "2026-12-23" },
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
