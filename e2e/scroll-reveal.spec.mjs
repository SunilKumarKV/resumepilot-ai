import { expect, test } from "@playwright/test";

test("landing content is visible without JavaScript and with reduced motion", async ({ browser, baseURL, page }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const staticPage = await context.newPage();
    await staticPage.goto(new URL("/", baseURL).href);
    await expect(staticPage.locator("#features")).toHaveCSS("opacity", "1");
    await expect(staticPage.locator("[data-reveal]")).toHaveCount(0);
  } finally {
    await context.close();
  }

  await page.setViewportSize({ width: 390, height: 500 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("#features")).toHaveCSS("opacity", "1");
  await expect(page.locator("#features")).toHaveCSS("transform", "none");
});

test("fallback reveals a section without changing its layout position", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...args) => !args[0].startsWith("animation-timeline:") && supports(...args);
  });
  await page.goto("/");
  const features = page.locator("#features");
  await expect(features).toHaveAttribute("data-reveal", "pending");
  const offset = await features.evaluate((element) => element.offsetTop);
  await features.scrollIntoViewIfNeeded();
  await expect(features).toHaveAttribute("data-reveal", "entered");
  await expect(features).toHaveCSS("opacity", "1");
  expect(await features.evaluate((element) => element.offsetTop)).toBe(offset);
});
