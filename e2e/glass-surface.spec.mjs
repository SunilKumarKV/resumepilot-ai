import { expect, test } from "@playwright/test";

test("sticky glass surfaces use an opaque fallback under reduced transparency", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  const computed = () => header.evaluate((element) => {
    const style = getComputedStyle(element);
    return { blur: style.backdropFilter, background: style.backgroundColor };
  });
  expect((await computed()).blur).toBe("blur(14px)");
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await expect.poll(appliedFallback).toBe(true);
  async function appliedFallback() {
    const style = await computed();
    return style.blur === "none" && style.background === "rgb(255, 255, 255)";
  }
});
