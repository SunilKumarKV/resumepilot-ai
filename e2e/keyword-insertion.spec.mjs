import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("reviews keyword changes in tailoring before publishing a version", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const account = { email: `progression-${randomUUID()}@example.test`, password: "Synthetic-Career-2026" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Synthetic Candidate" } })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { headers, data: account })).status()).toBe(200);
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const upload = await page.request.post("/api/resumes", { headers, multipart: { file: { name: "Progression.pdf", mimeType: "application/pdf", buffer } } });
  expect(upload.status()).toBe(201);
  const { id } = await upload.json();
  const analysis = `/api/resumes/${id}/analysis`;
  expect((await page.request.post(analysis, { headers, data: { consent: true, provider: "fake" } })).ok()).toBe(true);
  const profile = await (await page.request.get(analysis)).json();
  expect((await page.request.patch(analysis, { headers, data: {
    editVersion: profile.editVersion, edits: { ...profile.edits, skills: { hidden: [], entries: [{ id: randomUUID(), name: "NodeJS", details: null }] } },
  } })).ok()).toBe(true);
  const job = await page.request.post("/api/jobs", { headers, data: {
    title: "Progression fixture developer", description: "Synthetic listing", requiredSkills: ["Node.js", "Kotlin"],
  } });
  expect(job.status()).toBe(201);
  const { id: jobId } = await job.json();

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/compare/workspace?mode=versions&resumeId=${id}&jobSource=private&jobId=${jobId}`);
  await page.getByRole("button", { name: "Tailor selected resume" }).click();
  const panel = page.getByRole("region", { name: "Review job keywords" });
  await panel.getByRole("button", { name: "Check keyword wording" }).click();
  await expect(panel.getByText(/Have you used Kotlin/)).toBeVisible();
  await panel.getByRole("button", { name: "Reject keyword" }).click();
  await expect(panel.getByRole("button", { name: "Save accepted keywords as a new version" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Accept keyword" }).click();
  await panel.getByRole("button", { name: "Save accepted keywords as a new version" }).click();
  await panel.getByRole("link", { name: "Open keyword version" }).click();
  await expect(page.getByRole("region", { name: "Live resume preview" })).toContainText("Node.js");
  await expect(page.getByRole("region", { name: "Live resume preview" })).not.toContainText("Kotlin");
});
