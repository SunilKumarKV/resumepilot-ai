import { expect, test } from "@playwright/test";

test("landing demo waits until visible, keeps its frame stable, and pauses by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 420 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.goto("/");
  const poster = page.locator("main picture img");
  const figure = poster.locator("xpath=ancestor::figure");
  const size = await figure.boundingBox();
  await expect(poster).toHaveAttribute("loading", "eager");
  await expect(page.locator(".landing-demo-layer")).toHaveCount(0);
  await figure.scrollIntoViewIfNeeded();
  const layer = page.locator(".landing-demo-layer");
  await expect(layer).toHaveAttribute("data-demo-ready", "true");
  await expect(layer.locator("img")).toHaveAttribute("loading", "lazy");
  await expect(layer.locator("img")).toHaveAttribute("src", /comparison-preview-light\.webp/);
  await expect(layer).toHaveCSS("animation-play-state", "running");
  const after = await figure.boundingBox();
  expect(after.height).toBe(size.height);
  expect(after.width).toBe(size.width);

  await page.getByRole("button", { name: "Pause preview" }).focus();
  await page.keyboard.press("Enter");
  await expect(layer).toHaveCSS("animation-play-state", "paused");
  await page.getByRole("button", { name: "Play preview" }).press("Enter");
  await expect(layer).toHaveCSS("animation-play-state", "running");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(layer).toHaveCount(0);
  await expect(poster).toBeVisible();
});

test("dark poster remains available without JavaScript and under reduced motion", async ({ page, browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: "dark" });
  try {
    const staticPage = await context.newPage();
    await staticPage.goto(new URL("/", baseURL).href);
    const poster = staticPage.locator("main picture img");
    await expect.poll(() => poster.evaluate((image) => decodeURIComponent(image.currentSrc))).toContain("comparison-preview-dark.webp");
    await expect(staticPage.locator(".landing-demo-layer")).toHaveCount(0);
  } finally {
    await context.close();
  }

  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  await expect.poll(() => page.locator("main picture img").evaluate((image) => decodeURIComponent(image.currentSrc))).toContain("comparison-preview-dark.webp");
  await expect(page.locator(".landing-demo-layer")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pause preview" })).toHaveCount(0);
});
