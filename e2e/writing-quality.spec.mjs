import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test("reviews exact writing findings and ignores spelling without changing the content score", async ({ page, baseURL }) => {
  const name = "Writing advisory.pdf";
  const { id, headers } = await uploadAdvisoryResume(page, baseURL, [
    "Summary", "I has worked on various tasks.", "Projects", "The report was developed and sucessful.",
  ], name);
  expect((await page.request.post(`/api/resumes/${id}/analysis`, { headers, data: { provider: "fake", consent: true } })).ok()).toBe(true);
  const before = await (await page.request.get(`/api/resumes/${id}/analysis`)).json();

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/resumes");
  await page.getByRole("button", { name: `Preview ${name}` }).click();
  const quality = page.getByRole("region", { name: "Resume Quality" });
  await quality.getByRole("tab", { name: "Content score" }).focus();
  await page.keyboard.press("ArrowRight");
  const advisory = quality.getByRole("tabpanel", { name: "Writing advisory" });
  await expect(advisory.getByText("sucessful", { exact: true })).toBeVisible();
  await expect(advisory.getByText(/Grammar · Line/)).toBeVisible();
  await advisory.getByLabel("Ignore spelling words").fill("sucessful");
  await advisory.getByRole("button", { name: "Apply ignore list" }).click();
  await expect(advisory.getByText("sucessful", { exact: true })).toHaveCount(0);
  const after = await (await page.request.get(`/api/resumes/${id}/analysis`)).json();
  expect(after.quality).toEqual(before.quality);
});
