import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { DatabaseService } from "../apps/api/dist/database/database.module.js";

test.skip(Boolean(process.env.E2E_BASE_URL), "Requires disposable local release fixtures and the fake worker.");

test("uploads, queues analysis, finds a live listing, saves and exports a private report", async ({ page, browser, baseURL }) => {
  const env = fileURLToPath(new URL("../.env", import.meta.url));
  if (!process.env.DATABASE_URL && existsSync(env)) loadEnvFile(env);
  const db = new DatabaseService({ DATABASE_URL: process.env.DATABASE_URL });
  const other = await browser.newContext({ baseURL });
  const users = [];
  const marker = randomUUID().slice(0, 8);
  const title = `Synthetic release analyst ${marker}`;
  const headers = { Origin: new URL(baseURL).origin };
  let job;
  const privateResponse = async (path) => {
    const response = await page.request.get(path);
    await expect(response).toBeOK();
    expect(response.headers()["cache-control"]).toMatch(/\bprivate\b/);
    expect(response.headers()["cache-control"]).toMatch(/\bno-store\b/);
    return response;
  };

  async function signIn(request) {
    const login = { email: `release-${randomUUID()}@example.test`, password: "Synthetic-Release-2026" };
    expect((await request.post("/api/auth/register", { headers, data: { ...login, displayName: "Synthetic release candidate" } })).status()).toBe(201);
    users.push((await db.user.findUniqueOrThrow({ where: { email: login.email }, select: { id: true } })).id);
    await expect(await request.post("/api/auth/login", { headers, data: login })).toBeOK();
  }

  try {
    await signIn(page.request);
    await signIn(other.request);
    job = await db.campusJob.create({ data: { title, description: "Synthetic role for the release workflow.",
      provider: "release-fixture", externalId: marker, status: "published", requiredSkills: ["Python"] } });
    const name = `Synthetic release CV ${marker}.pdf`;
    const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
    await page.goto("/resumes");
    await page.getByLabel("Resume file").setInputFiles({ name, mimeType: "application/pdf", buffer });
    await page.getByRole("button", { name: "Upload resume", exact: true }).click();
    await expect(page.getByText("Resume uploaded.", { exact: true })).toBeVisible();
    const { id: resumeId } = (await (await privateResponse("/api/resumes")).json()).find((resume) => resume.fileName === name);
    await page.getByRole("button", { name: `Preview ${name}`, exact: true }).click();
    const enqueued = page.waitForResponse((response) => /\/analysis\/jobs$/.test(response.url()) && response.request().method() === "POST");
    await page.getByRole("button", { name: "Analyze Resume", exact: true }).click();
    const accepted = await enqueued;
    expect(accepted.status()).toBe(202);
    const { id: analysisId } = await accepted.json();
    await expect(page.getByText("Analysis ready for review.", { exact: true })).toBeVisible();
    const analysis = await privateResponse(`/api/v1/analysis-jobs/${analysisId}`);
    expect(await analysis.json()).toMatchObject({ state: "succeeded" });
    expect((await other.request.get(`/api/v1/analysis-jobs/${analysisId}`)).status()).toBe(404);

    await page.goto("/placement");
    await page.getByLabel("Search title, company, or skills").fill(marker);
    await page.getByRole("button", { name: "Search live jobs" }).click();
    await page.getByRole("link", { name: `Compare with ${title}` }).click();
    await page.getByLabel("Resume", { exact: true }).selectOption(resumeId);
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(page.getByRole("region", { name: "Resume-to-job match" })).toBeVisible();
    await page.getByRole("button", { name: "Save Analysis", exact: true }).click();
    await page.getByRole("link", { name: "Open saved report", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/[a-f0-9-]+$/);
    const reportId = new URL(page.url()).pathname.split("/").at(-1);
    await privateResponse(`/api/saved-analyses/${reportId}`);
    const pdf = await privateResponse(`/api/saved-analyses/${reportId}/pdf`);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download PDF" }).click();
    expect((await download).suggestedFilename()).toBe(`resumepilot-analysis-${reportId}.pdf`);
    for (const path of [`/api/resumes/${resumeId}`, `/api/saved-analyses/${reportId}`, `/api/saved-analyses/${reportId}/pdf`]) {
      expect((await other.request.get(path)).status()).toBe(404);
    }
  } finally {
    await other.close();
    try {
      if (users.length) await db.user.deleteMany({ where: { id: { in: users } } });
      if (job) await db.campusJob.delete({ where: { id: job.id } });
    } finally { await db.$disconnect(); }
  }
});
