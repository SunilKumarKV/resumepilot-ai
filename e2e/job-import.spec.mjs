import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test.use({ viewport: { width: 375, height: 812 } });

test("reviews a private URL import and offers fallbacks for denied sites", async ({ page, baseURL }) => {
  await uploadAdvisoryResume(page, baseURL, ["Skills", "SQL"], "Job import fixture.pdf");
  await page.route("**/api/jobs/import-url", async (route) => {
    const { url } = route.request().postDataJSON();
    if (url.includes("linkedin.com")) return route.fulfill({ status: 422, json: {
      code: "job_import_denied", message: "This site doesn't allow automated import. Paste the job description instead.",
    } });
    return route.fulfill({ json: {
      title: "Data engineer", company: "Example", description: "Required skills: SQL.", location: null,
      requiredSkills: ["SQL"], preferredSkills: [], minimumExperienceYears: null, experienceNote: null,
      originalUrl: url, importedFromUrl: true,
    } });
  });
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Add a job", exact: true }).click();
  await page.getByRole("tab", { name: "Paste description" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "From a link" })).toBeFocused();
  await page.getByLabel("Public job link").fill("https://www.linkedin.com/jobs/view/123");
  await page.getByRole("button", { name: "Import for review" }).click();
  await expect(page.getByText(/doesn't allow automated import/)).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "From a link" }).getByRole("link", { name: "Save a job link" }))
    .toHaveAttribute("href", "#save-job-link");
  await page.getByRole("button", { name: "Paste the description to get matching" }).click();
  await expect(page.getByRole("tab", { name: "Paste description" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "From a link" }).click();
  await page.getByLabel("Public job link").fill("https://example.com/jobs/123");
  await page.getByRole("button", { name: "Import for review" }).click();
  await expect(page.getByRole("heading", { name: "Review imported job" })).toBeVisible();
  await expect(page.getByLabel("Original job description")).toHaveValue("Required skills: SQL.");
  await page.getByRole("button", { name: "Save job description" }).click();
  await expect(page.getByRole("link", { name: "Compare this job" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Track application" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Generate interview practice" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
