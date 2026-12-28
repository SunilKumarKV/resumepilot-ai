import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  ...base,
  testDir: "./visual",
  updateSnapshots: "none",
  webServer: base.webServer?.map((server) => ({ ...server, cwd: root })),
  snapshotPathTemplate: "{testDir}/baselines/{platform}/{projectName}/{arg}{ext}",
  use: {
    ...base.use,
    locale: "en-US",
    timezoneId: "UTC",
    contextOptions: { ...base.use?.contextOptions, reducedMotion: "reduce" },
    deviceScaleFactor: 1,
  },
  projects: [
    { name: "desktop-light", use: { viewport: { width: 1440, height: 960 }, colorScheme: "light" } },
    { name: "desktop-dark", use: { viewport: { width: 1440, height: 960 }, colorScheme: "dark" } },
    { name: "mobile-light", use: { viewport: { width: 390, height: 844 }, colorScheme: "light", isMobile: true, hasTouch: true } },
  ],
  expect: {
    ...base.expect,
    toHaveScreenshot: { animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.001 },
  },
});
