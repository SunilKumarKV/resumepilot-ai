import { expect, test } from "@playwright/test";

test("sample score is available immediately without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(new URL("/sample-comparison", baseURL).href);
    const number = page.locator("#sample-match .count-up-final");
    await expect(number).toHaveText("50%");
    await expect(number).toHaveCSS("opacity", "1");
    await expect(number.locator("..")).toMatchAriaSnapshot(`- text: 50%`);
    await expect(page.locator("#sample-match .score-ring-fill")).toHaveCSS("opacity", "1");
  } finally {
    await context.close();
  }
});

test("score decoration respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/sample-comparison");
  await expect(page.locator("#sample-match .count-up-final")).toHaveCSS("opacity", "1");
  await expect(page.locator("#sample-match .score-ring-frames")).toHaveCSS("opacity", "0");
  await expect(page.locator("#sample-match .score-ring-fill")).toHaveCSS("animation-name", "none");
});
