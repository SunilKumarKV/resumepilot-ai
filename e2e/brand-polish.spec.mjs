import { expect, test } from "@playwright/test";

test("public metadata serves distinct light and dark social previews", async ({ page }) => {
  for (const path of ["/", "/sample-comparison"]) {
    await page.goto(path);
    const images = await page.locator('meta[property="og:image"]').evaluateAll((tags) => tags.map((tag) => new URL(tag.content).pathname));
    expect(images).toEqual([path === "/" ? "/social-preview.png" : "/opengraph-image/dark"]);
    const twitter = await page.locator('meta[name="twitter:image"]').getAttribute("content");
    expect(new URL(twitter, page.url()).pathname).toBe(path === "/" ? "/social-preview.png" : "/opengraph-image/light");
  }
  const previews = await Promise.all(["dark", "light"].map(async (theme) => {
    const response = await page.request.get(`/opengraph-image/${theme}`);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/png");
    const image = await response.body();
    expect(image.readUInt32BE(16)).toBe(1200);
    expect(image.readUInt32BE(20)).toBe(630);
    return image;
  }));
  expect(previews[0].equals(previews[1])).toBe(false);
  const legacy = await page.request.get("/opengraph-image");
  expect(legacy.ok()).toBe(true);
  expect((await legacy.body()).equals(previews[0])).toBe(true);
});
