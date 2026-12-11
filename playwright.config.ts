import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (`npm run e2e`). They drive the dev-only preview routes and
 * the public pages in Chromium, at a phone size and a desktop size. They need
 * no sign-in, no real payment and no secrets: every `POST /api/pay` is answered
 * inside the browser by the test (see e2e/helpers.ts).
 *
 * The previews exist only under `next dev`, and Next allows one dev server per
 * folder, so the suite reuses a dev server already running on E2E_PORT (3001 by
 * default; port 3000 belongs to another project on this machine) or starts one.
 */
const PORT = Number(process.env.E2E_PORT ?? 3001);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "phone",
      use: {
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: `${baseURL}/dev/pay-preview`,
    reuseExistingServer: true,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
