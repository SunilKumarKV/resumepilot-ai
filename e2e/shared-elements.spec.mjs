import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("resume previews and job comparisons share one transition name per snapshot", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const credentials = { email: `shared-motion-${randomUUID()}@example.test`, password: "Synthetic-Shared-Motion-2026" };
  await expect(await page.request.post("/api/auth/register", { headers, data: { ...credentials, displayName: "Shared Motion Candidate" } })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data: credentials })).toBeOK();
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  await expect(await page.request.post("/api/resumes", { headers, multipart: { file: { buffer, name: "Shared.pdf", mimeType: "application/pdf" } } })).toBeOK();
  await expect(await page.request.post("/api/jobs", { headers, data: {
    title: "Shared Motion Job", description: "Synthetic listing", requiredSkills: ["JavaScript"],
  } })).toBeOK();

  await page.addInitScript(() => {
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    window.sharedSnapshots = [];
    const names = () => Array.from(document.querySelectorAll("[data-shared-source], [data-shared-destination]"))
      .map((element) => element.style.viewTransitionName).filter(Boolean);
    document.startViewTransition = (update) => {
      const before = names();
      return start(async () => {
        await update();
        if (before.length) window.sharedSnapshots.push([before, names()]);
      });
    };
  });
  const verifyShared = async (selector) => {
    if (!await page.evaluate(() => Boolean(document.startViewTransition))) return;
    await expect.poll(() => page.evaluate(() => window.sharedSnapshots.length)).toBe(1);
    const [[before, after]] = await page.evaluate(() => window.sharedSnapshots);
    expect(before).toHaveLength(1);
    expect(before[0]).toMatch(/^shared-/);
    expect(after).toEqual(before);
    await expect(page.locator(selector)).not.toHaveCSS("view-transition-name", before[0]);
  };

  await page.goto("/resumes");
  await page.getByRole("button", { name: "Preview Shared.pdf" }).click();
  await expect(page.getByRole("heading", { name: "Preview of Shared.pdf" })).toBeVisible();
  await verifyShared("#resume-preview-title");

  await page.goto("/jobs");
  await page.getByRole("button", { name: "Shared Motion Job", exact: true }).click();
  await page.getByRole("link", { name: "Compare this job" }).click();
  await expect(page.getByLabel("Job", { exact: true })).toHaveValue(/^private:/);
  await verifyShared("#compare-job");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Shared Motion Job", exact: true }).click();
  await page.getByRole("link", { name: "Compare this job" }).click();
  await expect(page.getByLabel("Job", { exact: true })).toHaveValue(/^private:/);
  expect(await page.evaluate(() => window.sharedSnapshots ?? [])).toEqual([]);
});
