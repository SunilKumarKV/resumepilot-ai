import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

for (const { path, title, snapshot } of [
  { path: "/", title: "Know what to improve before you apply.", snapshot: "landing.png" },
  { path: "/sample-comparison", title: "Sample resume comparison", snapshot: "sample-comparison.png" },
  { path: "/login", title: "Sign in", snapshot: "sign-in.png" },
]) {
  test(`renders ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    if (path === "/") {
      expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
      await expect(page.locator(".landing-demo-layer")).toHaveCount(0);
      await page.locator("main picture img").evaluate((image) => image.decode());
    }
    await expect(page).toHaveScreenshot(snapshot, { fullPage: true });
  });
}

test("renders a new candidate dashboard", async ({ page, baseURL }) => {
  const headers = { Origin: new URL(baseURL).origin };
  const data = { email: `visual-${randomUUID()}@example.test`, password: "Synthetic-Visual-2026" };
  await expect(await page.request.post("/api/auth/register", {
    headers, data: { ...data, displayName: "Synthetic Candidate" },
  })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data })).toBeOK();
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Start with your resume" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Getting started" })).toBeVisible();
  await expect(page.getByText("Save a comparison to see it here.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Account menu" })).toHaveText("SC");
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("dashboard.png", { fullPage: true });

  const trigger = page.getByRole("button", { name: "Search workspace" });
  await trigger.focus();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog").getByRole("combobox");
  await expect(search).toBeFocused();
  await search.fill("applications");
  await expect(page.getByRole("option", { name: "Applications Page" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
