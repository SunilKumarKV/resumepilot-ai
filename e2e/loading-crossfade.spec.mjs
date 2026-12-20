import { expect, test } from "@playwright/test";

for (const reducedMotion of ["no-preference", "reduce"]) {
  test(`shared resume loading respects ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    let release;
    const waitForPreview = new Promise((resolve) => { release = resolve; });
    await page.route("**/api/shared-resume/view", async (route) => {
      await waitForPreview;
      await route.fulfill({ json: {
        content: { title: "Synthetic shared resume", summary: "", order: [], sections: {},
          settings: { template: "classic", typography: "standard", accent: "ink" } },
        expiresAt: "2030-01-01T00:00:00Z", download: false,
      } });
    });
    await page.addInitScript(() => {
      new MutationObserver((records) => {
        if (records.some((record) => record.attributeName === "data-loading-crossfade")) {
          document.documentElement.dataset.crossfadeTest = "ran";
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-loading-crossfade"] });
    });
    await page.goto(`/shared-resume#${"a".repeat(43)}`);
    const heading = page.getByRole("heading", { name: "Shared resume", exact: true });
    const before = await heading.boundingBox();
    try {
      await expect(page.getByRole("status")).toHaveText("Opening shared resume…");
      await expect(page.locator(".skeleton").first()).toBeVisible();
    } finally {
      release();
    }
    await expect(page.getByRole("region", { name: "Shared resume preview" })).toContainText("Synthetic shared resume");
    expect(await heading.boundingBox()).toEqual(before);
    if (reducedMotion === "reduce") {
      await expect(page.locator("html")).not.toHaveAttribute("data-crossfade-test");
    } else {
      await expect(page.locator("html")).toHaveAttribute("data-crossfade-test", "ran");
    }
    await expect(page.locator("[data-loading-overlay] .skeleton")).toHaveCount(0);
  });
}
