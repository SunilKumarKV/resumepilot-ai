import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("builds progression for a reviewed resume and target job on mobile", async ({ page, baseURL }) => {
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
    editVersion: profile.editVersion, edits: { ...profile.edits, skills: { hidden: [], entries: [{ id: randomUUID(), name: "JS", details: null }] } },
  } })).ok()).toBe(true);
  const job = await page.request.post("/api/jobs", { headers, data: {
    title: "Progression fixture developer", description: "Synthetic listing", requiredSkills: ["JavaScript", "Kotlin"],
  } });
  expect(job.status()).toBe(201);
  const { id: jobId } = await job.json();

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/career");
  const panel = page.getByRole("region", { name: "Career progression" });
  await panel.getByRole("button", { name: "Choose progression inputs" }).click();
  await panel.getByLabel("Reviewed resume").selectOption(id);
  await panel.getByLabel("Target job").selectOption(`private:${jobId}`);
  await panel.getByRole("button", { name: "Build progression" }).click();
  await expect(panel.getByText("Some listed required skills evidenced", { exact: false })).toBeVisible();
  await expect(panel.getByText("Kotlin (required)", { exact: true })).toBeVisible();
  await expect(panel.getByText(/Week 1 — Practice Kotlin/)).toBeVisible();
});
