import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("starts practice from Compare and reveals one question outline at a time", async ({ page, baseURL }) => {
  await page.goto("/interview-practice");
  await expect(page).toHaveURL(/\/login$/);
  const email = `practice-smoke-${randomUUID()}@example.test`;
  const password = "Synthetic-Practice-2026";
  const headers = { Origin: new URL(baseURL).origin };
  const registered = await page.request.post("/api/auth/register", {
    headers, data: { email, password, displayName: "Synthetic Candidate" },
  });
  expect(registered.status()).toBe(201);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);

  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const uploaded = await page.request.post("/api/resumes", {
    headers, multipart: { file: { name: "Synthetic Practice.pdf", mimeType: "application/pdf", buffer } },
  });
  expect(uploaded.status()).toBe(201);
  const { id } = await uploaded.json();
  await expect(await page.request.post(`/api/resumes/${id}/analysis`, {
    headers, data: { consent: true, provider: "fake" },
  })).toBeOK();

  await page.goto("/compare");
  await page.getByLabel("Resume", { exact: true }).selectOption(id);
  const job = page.getByLabel("Job", { exact: true });
  await job.selectOption({ label: "Junior Developer" });
  const jobChoice = await job.inputValue();
  await page.getByRole("link", { name: "Start Interview Practice" }).click();
  await expect(page.getByRole("heading", { name: "Interview Practice" })).toBeVisible();
  await expect(page.getByLabel("Resume", { exact: true })).toHaveValue(id);
  await expect(page.getByLabel("Job", { exact: true })).toHaveValue(jobChoice);
  await page.getByRole("checkbox", { name: "Campus timetable app" }).check();
  await page.getByRole("button", { name: "Generate Questions" }).click();
  await expect(page.getByText("Question 1 of 5")).toBeVisible();
  const suggested = page.getByText("Define a relevant concept in your own words.");
  await expect(suggested).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal suggested points" }).click();
  await expect(suggested).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Question 2 of 5")).toBeVisible();
  await expect(page.getByText("Clarify what success would look like.")).toHaveCount(0);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Project · Campus timetable app")).toBeVisible();
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(page.getByText("Question 2 of 5")).toBeVisible();
});
