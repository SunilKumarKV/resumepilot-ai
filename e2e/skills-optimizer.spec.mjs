import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("publishes an explicit skills order from reviewed skills at mobile width", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const account = { email: `skills-order-${randomUUID()}@example.test`, password: "Synthetic-Career-2026" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Synthetic Candidate" } })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { headers, data: account })).status()).toBe(200);
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const upload = await page.request.post("/api/resumes", { headers, multipart: { file: { name: "Skills order.pdf", mimeType: "application/pdf", buffer } } });
  expect(upload.status()).toBe(201);
  const { id } = await upload.json();
  const analysis = `/api/resumes/${id}/analysis`;
  expect((await page.request.post(analysis, { headers, data: { consent: true, provider: "fake" } })).ok()).toBe(true);
  const profile = await (await page.request.get(analysis)).json();
  expect((await page.request.patch(analysis, { headers, data: {
    editVersion: profile.editVersion, edits: { ...profile.edits, skills: { hidden: [], entries: [{ id: randomUUID(), name: "Writing", details: null }, { id: randomUUID(), name: "NodeJS", details: null }, { id: randomUUID(), name: "Node.js", details: null }] } },
  } })).ok()).toBe(true);
  const job = await page.request.post("/api/jobs", { headers, data: {
    title: "Skills order fixture developer", description: "Synthetic listing", requiredSkills: ["Node.js", "Kotlin"],
  } });
  expect(job.status()).toBe(201);
  const { id: jobId } = await job.json();

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/compare/workspace?mode=versions&resumeId=${id}&jobSource=private&jobId=${jobId}`);
  await page.getByRole("button", { name: "Tailor selected resume" }).click();
  const panel = page.getByRole("region", { name: "Optimize skills order" });
  await panel.getByRole("button", { name: "Preview skills order" }).click();
  const groups = panel.getByRole("group", { name: "Suggested skills order" });
  await expect(groups).toContainText(/Required by this job[\s\S]*NodeJS[\s\S]*Other reviewed skills[\s\S]*Writing/);
  await expect(groups).not.toContainText("Kotlin");
  await expect(panel.getByRole("link", { name: "Open optimized version" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Accept skills order and save version" }).click();
  await panel.getByRole("link", { name: "Open optimized version" }).click();
  const preview = page.getByRole("region", { name: "Live resume preview" });
  await expect(preview).toContainText(/NodeJS[\s\S]*Writing/);
  await expect(preview).not.toContainText("Kotlin");
});
