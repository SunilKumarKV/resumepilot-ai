import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test("confirms private contact suggestions only for the current preview", async ({ page, baseURL }) => {
  const name = "Identity advisory.pdf";
  const { id } = await uploadAdvisoryResume(page, baseURL, [
    "Name: Priya Sharma", "Address: 42 Cedar Road", "Pune 411001", "Skills", "JavaScript",
  ], name);
  const before = await (await page.request.get(`/api/resumes/${id}`)).json();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/resumes");
  const open = page.getByRole("button", { name: `Preview ${name}` });
  await open.click();
  const panel = page.getByRole("region", { name: "Name and address preview" });
  await expect(panel).toContainText("Detected, please confirm.");
  await expect(panel).toContainText("Priya Sharma");
  await expect(panel).toContainText("42 Cedar Road, Pune 411001");
  await panel.getByRole("button", { name: "Confirm for this preview" }).click();
  await expect(panel).toContainText("Confirmed for this preview only.");
  expect(await (await page.request.get(`/api/resumes/${id}`)).json()).toEqual(before);
  await page.reload();
  await open.click();
  await expect(panel).toContainText("Detected, please confirm.");
  await panel.getByRole("button", { name: "Dismiss" }).click();
  await expect(panel).toHaveCount(0);
});
