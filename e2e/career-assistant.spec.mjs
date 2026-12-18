import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("reviews selected job-match context, edits a roadmap, and retains milestone progress", async ({ page, baseURL }) => {
  const headers = { Origin: new URL(baseURL).origin };
  const credentials = { email: `career-${randomUUID()}@example.test`, password: "Synthetic-Career-2026" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...credentials, displayName: "Synthetic Candidate" } })).status()).toBe(201);
  await expect(await page.request.post("/api/auth/login", { headers, data: credentials })).toBeOK();
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const uploaded = await page.request.post("/api/resumes", { headers, multipart: {
    file: { name: "Career smoke.pdf", mimeType: "application/pdf", buffer },
  } });
  expect(uploaded.status()).toBe(201);
  const { id } = await uploaded.json();
  await expect(await page.request.post(`/api/resumes/${id}/analysis`, { headers, data: { consent: true, provider: "fake" } })).toBeOK();
  const job = await page.request.post("/api/jobs", { headers, data: {
    title: "Customer Support Associate", description: "Handle customer questions", requiredSkills: ["Communication"],
  } });
  expect(job.status()).toBe(201);
  const { id: jobId } = await job.json();
  await page.goto(`/compare?resumeId=${id}&jobId=${jobId}&jobSource=private`);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByRole("button", { name: "Save Analysis" }).click();
  await expect(page.getByRole("link", { name: "Open saved report" })).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/profile");
  await page.getByRole("link", { name: "Open Career Assistant" }).click();
  await page.getByLabel("Target role").fill("Customer Support Associate");
  await page.getByLabel("Study minutes per week").fill("60");
  await page.getByRole("button", { name: "Create goal" }).click();
  await expect(page.getByRole("heading", { name: "Customer Support Associate" })).toBeVisible();
  await page.getByLabel("Career question").fill("How can I transition to customer support?");
  await page.getByLabel("Saved job comparison").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Preview context" }).click();
  const preview = page.getByRole("region", { name: "Context preview" });
  await expect(preview.getByText(/Required topic to review · Communication/)).toBeVisible();
  await expect(preview.getByText(/Career smoke.pdf/)).toHaveCount(0);
  await page.getByRole("button", { name: "Generate plan" }).click();
  const draft = page.getByRole("region", { name: "Review plan draft" });
  await expect(draft.getByRole("link", { name: "Effective communication in the workplace" }).first()).toBeVisible();
  await draft.getByLabel("Practice task").first().fill("Draft and review two sample customer replies.");
  await draft.getByRole("button", { name: "Save plan" }).click();
  const roadmap = page.getByRole("region", { name: "Learning roadmap" });
  await expect(roadmap.getByText("Draft and review two sample customer replies.")).toBeVisible();
  await roadmap.getByLabel("Milestone status").first().selectOption("complete");
  await expect(roadmap.getByText(/1 of \d milestones complete/)).toBeVisible();
  await page.reload();
  await expect(roadmap.getByText(/1 of \d milestones complete/)).toBeVisible();
  await expect(roadmap.getByLabel("Milestone status").first()).toHaveValue("complete");
  await expect(page.getByText(/No verified salary source/)).toBeVisible();
});
