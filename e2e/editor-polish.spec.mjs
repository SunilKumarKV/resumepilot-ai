import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test("editor thumbnails and preview zoom preserve the draft save flow at 360px", async ({ page, baseURL }) => {
  const { id } = await uploadAdvisoryResume(page, baseURL, ["Skills", "JavaScript"], "Editor polish.pdf");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/resume-editor?resumeId=${id}`);
  await page.getByRole("button", { name: "Modern centered header", exact: true }).press("Enter");
  await expect(page.getByLabel("Template", { exact: true })).toHaveValue("modern");
  await page.getByLabel("Preview zoom").selectOption("150");
  await expect(page.getByRole("region", { name: "Scrollable resume preview" }).locator(":scope > div")).toHaveCSS("zoom", "1.5");
  await page.getByLabel("Resume title").fill("");
  await expect(page.getByText("Complete the title and entry names to save.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as resume version" })).toBeDisabled();
  await page.getByLabel("Resume title").fill("Polished draft");
  await expect(page.getByRole("region", { name: "Live resume preview" })).toContainText("Polished draft");
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
