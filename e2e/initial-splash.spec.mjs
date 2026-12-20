import { expect, test } from "@playwright/test";

test("shows the branded loading indicator only while initial assets are pending", async ({ page }) => {
  let release;
  const postponeImage = new Promise((resolve) => { release = resolve; });
  await page.route("**/_next/image?*", async (route) => {
    await postponeImage;
    await route.continue();
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  const splash = page.locator("[data-initial-splash]");
  try {
    await expect(splash).toBeVisible();
    await expect(splash).toHaveAttribute("aria-hidden", "true");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  } finally {
    release();
  }
  await expect(splash).toBeHidden();
  const missing = await page.goto("/synthetic-missing-splash-route");
  expect(missing.status()).toBe(404);
});
