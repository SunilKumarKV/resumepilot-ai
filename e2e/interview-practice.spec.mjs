import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("starts from Compare, resumes a mixed mock interview, and reviews feedback", async ({ page, baseURL }) => {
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
  const analysisPath = `/api/resumes/${id}/analysis`;
  const profile = await page.request.get(analysisPath).then((response) => response.json());
  await expect(await page.request.patch(analysisPath, { headers, data: {
    editVersion: profile.editVersion,
    edits: { ...profile.edits, projects: { hidden: [], entries: [{
      id: randomUUID(), name: "Campus timetable app", details: "I checked the room filter.",
    }] } },
  } })).toBeOK();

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

  await page.getByLabel("Interview session mode").selectOption("mixed");
  await page.getByRole("button", { name: "Start interview session" }).click();
  await expect(page.getByText(/Interview question 1 of 5/)).toBeVisible();
  const mock = page.getByRole("region", { name: "Saved interview sessions" });
  await expect(mock.getByText("Suggested answer points")).toHaveCount(0);
  await mock.getByLabel("Your answer").fill("I tested the room filter against normal and empty input and checked the expected result.");
  await mock.getByRole("button", { name: "Save answer" }).click();
  await expect(mock.getByText("Suggested answer points")).toBeVisible();
  await mock.getByRole("button", { name: "Next question" }).click();
  await mock.getByRole("button", { name: "Skip question" }).click();
  await expect(mock.getByText("Question skipped.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Interview question 3 of 5/)).toBeVisible();
  await page.getByRole("button", { name: "Skip question" }).click();
  await page.getByRole("button", { name: "Next question" }).click();
  await page.getByLabel("Your answer").fill("My team needed a timetable. I owned the room filter, checked empty inputs, and documented the results.");
  await page.getByRole("button", { name: "Save answer" }).click();
  await page.getByRole("button", { name: "Next question" }).click();
  await page.getByRole("button", { name: "Skip question" }).click();
  await page.getByRole("button", { name: "Evaluate answers" }).click();
  await expect(page.getByRole("heading", { name: "Preparation score" })).toBeVisible();
  await expect(page.getByText(/2 of 5 assessed · 3 skipped/)).toBeVisible();
  await page.getByText("Question 1 feedback", { exact: true }).click();
  await expect(page.getByRole("blockquote").filter({ hasText: "I tested the room filter" })).toBeVisible();
  await page.getByText("Question 4 feedback", { exact: true }).click();
  await expect(page.getByText("STAR details to strengthen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Practice plan" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Preparation score" })).toBeVisible();
  await page.getByRole("button", { name: "Delete interview" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByRole("heading", { name: "Preparation score" })).toHaveCount(0);
});
