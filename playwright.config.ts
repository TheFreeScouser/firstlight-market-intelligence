import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run against `next dev` with the offline test providers enabled
 * (they are refused in production builds) and a local Supabase stack.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: "http://localhost:3000", trace: "off", screenshot: "only-on-failure" },
  projects: [
    // Chromium only: the sandbox ships Chromium; tablet uses a tablet-sized viewport.
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } }, testIgnore: /responsive\.spec\.ts/ },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 }, isMobile: false, hasTouch: true }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: {
    command: "npx next dev -p 3000",
    url: "http://localhost:3000/login",
    reuseExistingServer: true,
    timeout: 120_000,
    env: { MI_ENABLE_TEST_PROVIDERS: "true" },
  },
});
