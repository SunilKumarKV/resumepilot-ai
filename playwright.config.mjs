import { defineConfig, devices } from "@playwright/test";

const apiOrigin = "http://127.0.0.1:44009";
const localOrigin = "http://localhost:33009";
const stagingOrigin = process.env.E2E_BASE_URL;
const baseURL = stagingOrigin ?? localOrigin;
const localServers = [
  {
    command: "pnpm --filter @resumepilot/api start",
    url: `${apiOrigin}/ready`,
    env: { API_PORT: "44009", WEB_ORIGIN: localOrigin, NODE_ENV: "test", AI_PROVIDER: "fake" },
  },
  {
    command: "pnpm --filter @resumepilot/web exec next start --port 33009",
    url: `${localOrigin}/login`,
    env: { API_INTERNAL_ORIGIN: apiOrigin },
  },
];

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  use: { baseURL, ...devices["Desktop Chrome"] },
  webServer: stagingOrigin ? undefined : localServers,
});
