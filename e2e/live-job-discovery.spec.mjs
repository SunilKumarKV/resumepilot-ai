import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test.use({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });

test("live job filters, empty actions and focus fit a 375px viewport", async ({ page, baseURL }) => {
  await uploadAdvisoryResume(page, baseURL, ["Skills", "JavaScript"], "Live job search fixture.pdf");
  await page.goto("/jobs");
  const filters = page.getByRole("group", { name: "Search filters" });
  const search = filters.getByRole("textbox", { name: "Search title, company, or skills" });
  await search.fill(`Missing fixture ${randomUUID()}`);
  await search.press("Tab");
  await expect(filters.getByRole("textbox", { name: "Location" })).toBeFocused();
  await filters.getByRole("button", { name: "Search live jobs" }).click();
  await expect(page.getByText("No live jobs match these filters. Try broadening your search.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Save a job link" })).toHaveAttribute("href", "/jobs#save-job-link");
  await expect(page.getByRole("link", { name: "Suggest a company" })).toHaveAttribute("href", "/jobs#suggest-company");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
