import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  ...base,
  testDir: "./e2e",
  webServer: base.webServer?.map((server) => ({ ...server, cwd: root })),
});
