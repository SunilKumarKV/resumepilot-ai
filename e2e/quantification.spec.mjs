import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test("previews a user-supplied achievement figure and inserts it only on approval", async ({ page, baseURL }) => {
  const { id } = await uploadAdvisoryResume(page, baseURL, ["Projects", "Built a scheduled report."], "Achievement.pdf");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/resume-editor?resumeId=${id}`);
  await page.getByText("Projects (0)", { exact: true }).click();
  await page.getByRole("button", { name: "Add entry", exact: true }).filter({ visible: true }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).filter({ visible: true }).fill("Scheduled reports");
  await page.getByText("Add a measured achievement", { exact: true }).click();
  await page.getByLabel("What did you do?").fill("Automated weekly reporting");
  await page.getByLabel("What did you measure?").selectOption("hours");
  await expect(page.getByRole("button", { name: "Insert achievement bullet" })).toBeDisabled();
  await page.getByLabel(/How many hours/).fill("02.50");
  await expect(page.getByText(/02\.50 hours saved/)).toBeVisible();
  await expect(page.getByLabel("Bullets", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Insert achievement bullet" }).click();
  await expect(page.getByLabel("Bullets", { exact: true })).toHaveValue("Automated weekly reporting (02.50 hours saved).");
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByText("Projects (1)", { exact: true }).click();
  await expect(page.getByLabel("Bullets", { exact: true })).toHaveValue("Automated weekly reporting (02.50 hours saved).");
});
