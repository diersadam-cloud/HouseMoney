import { defineConfig, devices } from "@playwright/test";
import { loadEnvFile } from "node:process";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) loadEnvFile(".env.local");

/**
 * Browser journeys. Locally reuses `pnpm dev` on :3000 if running; CI runs a
 * production build (`pnpm build && pnpm start`). Requires the local Supabase stack.
 */
const port = Number(process.env.E2E_PORT ?? 3000);
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  // Dev mode compiles each route on first visit; give assertions room for that.
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "off" },
  webServer: {
    command: process.env.CI ? `pnpm start -p ${port} -H 127.0.0.1` : `pnpm dev -p ${port}`,
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: true,
    timeout: 120_000,
    // The assistant e2e test talks to a scripted test double on this port (tests/fixtures/fake-anthropic.ts).
    env: { ANTHROPIC_API_KEY: "test-key-for-local-double", ANTHROPIC_BASE_URL: "http://127.0.0.1:55990" },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
  ],
});
