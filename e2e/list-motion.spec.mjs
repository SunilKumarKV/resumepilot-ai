import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("workspace lists use reflow and preserve filtering with reduced motion", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const credentials = { email: `list-motion-${randomUUID()}@example.test`, password: "Synthetic-Resume-Motion-2026" };
  await expect(await page.request.post("/api/auth/register", { headers, data: { ...credentials, displayName: "Motion Candidate" } })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data: credentials })).toBeOK();
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  for (const name of ["Alpha.pdf", "Zulu.pdf"]) {
    await expect(await page.request.post("/api/resumes", { headers, multipart: { file: { buffer, name, mimeType: "application/pdf" } } })).toBeOK();
  }

  await page.addInitScript(() => {
    const start = document.startViewTransition?.bind(document);
    if (start) {
      document.startViewTransition = (update) => {
        document.documentElement.dataset.reflowTest = "started";
        return start(update);
      };
    }
  });
  await page.goto("/resumes");
  const cards = page.locator("[data-list-card] h3");
  await expect(cards).toHaveText(["Zulu.pdf", "Alpha.pdf"]);
  await page.getByLabel("Sort by").selectOption("name");
  await expect(cards).toHaveText(["Alpha.pdf", "Zulu.pdf"]);
  if (await page.evaluate(() => CSS.supports("view-transition-name", "match-element"))) {
    await expect(page.locator("html")).toHaveAttribute("data-reflow-test", "started");
    await expect(page.locator("html")).not.toHaveAttribute("data-list-transition", "");
  }

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => { delete document.documentElement.dataset.reflowTest; });
  await page.getByLabel("Search resumes").fill("Zulu");
  await expect(cards).toHaveText(["Zulu.pdf"]);
  await expect(page.locator("html")).not.toHaveAttribute("data-reflow-test", "started");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/placement");
  await page.getByLabel("Search title, company, or skills").fill("Synthetic nonmatching listing");
  await page.getByRole("button", { name: "Search live jobs" }).click();
  await expect(page).toHaveURL(/q=Synthetic\+nonmatching\+listing/);
  await expect(page.getByText("No live jobs match these filters. Try broadening your search.")).toBeVisible();
});
