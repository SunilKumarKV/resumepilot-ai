import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("controls and success feedback respect the motion preference", async ({ page, baseURL, browser }) => {
  const headers = { Origin: baseURL };
  const credentials = { email: `micro-motion-${randomUUID()}@example.test`, password: "Synthetic-Micro-Motion-2026" };
  await expect(await page.request.post("/api/auth/register", { headers, data: { ...credentials, displayName: "Micro Motion Candidate" } })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data: credentials })).toBeOK();
  await page.goto("/resumes");
  const upload = page.getByRole("button", { name: "Upload resume", exact: true });
  await upload.hover();
  await expect(upload).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, -1)");

  const checkbox = page.getByRole("checkbox", { name: "Show archived resumes" });
  await checkbox.focus();
  await page.keyboard.press("Space");
  await expect(checkbox).toBeChecked();
  await expect(checkbox).toHaveCSS("animation-name", "ui-confirm-motion");
  await page.keyboard.press("Space");

  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  await page.locator("input[type=file]").setInputFiles({ name: "Micro.pdf", buffer, mimeType: "application/pdf" });
  await upload.click();
  const toast = page.locator('[data-sonner-toast][data-type="success"]');
  await expect(toast).toContainText("Resume uploaded.");
  await expect(toast.locator(".ui-success-tick")).toHaveAttribute("aria-hidden", "true");
  await expect(toast.locator(".ui-success-tick")).toHaveCSS("animation-name", "ui-confirm-motion");

  const card = page.locator("[data-list-card]");
  await card.hover();
  await expect(card).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, -2)");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(card).toHaveCSS("transform", "none");
  await expect(toast.locator(".ui-success-tick")).toHaveCSS("animation-name", "none");
  await checkbox.check();
  await expect(checkbox).toHaveCSS("animation-name", "none");

  const touch = await browser.newContext({ hasTouch: true, isMobile: true,
    viewport: { width: 360, height: 800 }, storageState: await page.context().storageState() });
  try {
    const mobile = await touch.newPage();
    await mobile.goto(new URL("/resumes", baseURL).href);
    const mobileCard = mobile.locator("[data-list-card]");
    await mobileCard.hover();
    await expect(mobileCard).toHaveCSS("transform", "none");
    await expect(mobile.getByRole("button", { name: "Preview Micro.pdf" })).toBeVisible();
  } finally {
    await touch.close();
  }
});
