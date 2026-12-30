import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

if (process.env.NODE_ENV === "production" && process.env.ALLOW_FIXTURES_IN_PRODUCTION !== "true") {
  throw new Error("Refusing browser fixtures in production mode without ALLOW_FIXTURES_IN_PRODUCTION=true.");
}

const apiOrigin = "http://127.0.0.1:44009";
const localOrigin = "http://localhost:33009";
const stagingOrigin = process.env.E2E_BASE_URL;
const baseURL = stagingOrigin ?? localOrigin;
if (!stagingOrigin) process.env.E2E_MAIL_OUTBOX ??= mkdtempSync(join(tmpdir(), "rp-e2e-mail-"));
const localServers = [
  {
    command: "pnpm --filter @resumepilot/api start",
    url: `${apiOrigin}/ready`,
    env: { API_PORT: "44009", WEB_ORIGIN: localOrigin, NODE_ENV: "test", AI_PROVIDER: "fake", BILLING_MODE: "fake", MAIL_DRIVER: "console", MAIL_OUTBOX_DIR: process.env.E2E_MAIL_OUTBOX },
  },
  {
    command: "pnpm --filter @resumepilot/api analysis:worker",
    wait: { stdout: /Resume analysis worker started/ },
    env: { NODE_ENV: "test", AI_PROVIDER: "fake", BILLING_MODE: "fake", MAIL_DRIVER: "disabled" },
  },
  {
    command: "pnpm --filter @resumepilot/web exec next start --port 33009",
    url: `${localOrigin}/login`,
    env: { API_INTERNAL_ORIGIN: apiOrigin, SHOW_SAMPLE_CONTENT: "true", NEXT_DIST_DIR: ".next" },
  },
];

export default defineConfig({
  testDir: "./e2e",
  globalTeardown: stagingOrigin ? undefined : fileURLToPath(new URL("./e2e/mail-cleanup.mjs", import.meta.url)),
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL },
  webServer: stagingOrigin ? undefined : localServers,
});
