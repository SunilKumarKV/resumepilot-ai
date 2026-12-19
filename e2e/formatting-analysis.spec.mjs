import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test("shows formatting signals and layout limits in the private preview", async ({ page, baseURL }) => {
  const name = "Formatting advisory.pdf";
  await uploadAdvisoryResume(page, baseURL, ["Skills", "Projects", "Project | Role | Result", "Skills"], name);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/resumes");
  await page.getByRole("button", { name: `Preview ${name}` }).click();
  const panel = page.getByRole("region", { name: "Formatting advisory", exact: true });
  await expect(panel).toContainText("Possible tables");
  await expect(panel).toContainText(/possible signal · line 3/);
  await expect(panel).toContainText("Reading order cues");
  await expect(panel).toContainText("cannot be verified here");
});
