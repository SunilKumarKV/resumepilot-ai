import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

test("reviews an MCA project, edits a draft, and saves an approved bullet", async ({ page }) => {
  const email = `coach-smoke-${randomUUID()}@example.test`;
  const password = "Synthetic-Coach-Demo-2026";
  await page.goto("/register");
  await page.getByLabel("Display name").fill("Synthetic MCA candidate");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sign in with your email and password." })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Resumes", exact: true }).click();

  await page.getByLabel("Resume file").setInputFiles(fileURLToPath(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url)));
  await page.getByRole("button", { name: "Upload resume", exact: true }).click();
  const preview = page.getByRole("button", { name: "Preview resume-text.pdf", exact: true });
  await preview.click();
  await page.getByRole("button", { name: "Analyze Resume", exact: true }).click();
  await page.getByRole("button", { name: "Coach Campus timetable app", exact: true }).click();

  const coach = page.getByRole("region", { name: "Project Coach", exact: true });
  await expect(coach.getByLabel("Project title")).toHaveValue("Campus timetable app");
  await expect(coach.getByRole("button", { name: "Generate Bullets" })).toBeDisabled();
  await coach.getByLabel("Problem solved").fill("Students missed classroom changes");
  await coach.getByLabel("Tools used").fill("TypeScript and SQLite");
  await coach.getByLabel("Your personal contribution").fill("Built the room change filter and tested its empty state");
  await coach.getByLabel("Result you can verify").fill("Students could see updated rooms in one list");
  await coach.getByRole("checkbox").check();
  await coach.getByRole("button", { name: "Generate Bullets" }).click();
  await expect(coach.getByText(/Your personal contribution: Built the room change filter/)).toBeVisible();
  const wording = "Built and tested the room-change filter using TypeScript.";
  await coach.getByLabel("Draft bullet 1", { exact: true }).fill(wording);
  await coach.getByRole("button", { name: "Save approved bullet" }).first().click();
  await expect(coach.getByRole("status")).toHaveText("Candidate-approved bullet saved.");

  await page.reload();
  await preview.click();
  const projects = page.getByRole("region", { name: "Projects", exact: true });
  await expect(projects.getByText("Candidate-approved bullets", { exact: true })).toBeVisible();
  await expect(projects.getByText(wording, { exact: true })).toBeVisible();
});
