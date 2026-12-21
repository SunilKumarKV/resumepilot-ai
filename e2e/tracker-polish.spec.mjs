import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("tracker highlights a keyboard drop, updates its count, and opens a mobile details drawer", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const account = { email: `tracker-polish-${randomUUID()}@example.test`, password: "Synthetic-Tracker-2026" };
  await expect(await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Tracker Candidate" } })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data: account })).toBeOK();
  const job = await page.request.post("/api/jobs", { headers, data: { title: "Tracker layout fixture", description: "Synthetic posting" } });
  await expect(job).toBeOK();
  await expect(await page.request.post("/api/applications", { headers, data: {
    jobId: (await job.json()).id, jobSource: "private", requestId: randomUUID(),
  } })).toBeOK();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/applications");
  const move = page.getByRole("button", { name: "Move Tracker layout fixture" });
  await move.focus();
  await page.keyboard.press("Space");
  await expect(page.locator("[data-application-overlay]")).toContainText("Tracker layout fixture");
  await page.keyboard.press("ArrowRight");
  const applied = page.getByRole("region", { name: "Applied", exact: true });
  await expect(applied).toHaveAttribute("data-drop-target", "active");
  await page.keyboard.press("Space");
  await expect(page.locator("[data-application-overlay]")).toHaveCount(0);
  await expect(applied.getByRole("heading", { name: "Applied 1", exact: true })).toBeVisible();
  await expect(applied.getByRole("combobox", { name: "Stage", exact: true })).toHaveValue("applied");

  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const details = page.getByRole("button", { name: "View details for Tracker layout fixture" });
  await details.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Application details" });
  await expect(drawer).toContainText("Applied");
  await expect(drawer).toHaveCSS("animation-name", "none");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(details).toBeFocused();
  await expect(applied.getByRole("combobox", { name: "Stage", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
