import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "node:process";
import { expect, test } from "@playwright/test";
import { DatabaseService } from "../apps/api/dist/database/database.module.js";

test.skip(Boolean(process.env.E2E_BASE_URL), "Requires a disposable local database and the operator provisioning command.");

test("admin inspects a failed job, filters usage, resolves feedback, and audits a flag change", async ({ page, browser, baseURL }) => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const env = fileURLToPath(new URL("../.env", import.meta.url));
  if (!process.env.DATABASE_URL && existsSync(env)) loadEnvFile(env);
  const db = new DatabaseService({ DATABASE_URL: process.env.DATABASE_URL });
  const ids = [];
  const priorFlag = await db.operationsFlag.findUnique({ where: { key: "candidateFeedback" } });
  const context = await browser.newContext({ baseURL });
  const headers = { Origin: new URL(baseURL).origin };
  const reference = randomUUID();
  async function register(request, role) {
    const login = { email: `${role}-${reference}@example.test`, password: "Synthetic-Admin-35" };
    const response = await request.post("/api/auth/register", { headers, data: { ...login, displayName: "Synthetic operator test" } });
    expect(response.status()).toBe(201);
    const user = await db.user.findUniqueOrThrow({ where: { email: login.email }, select: { id: true } });
    ids.push(user.id);
    return { id: user.id, login };
  }
  try {
    await db.operationsFlag.deleteMany({ where: { key: "candidateFeedback" } });
    const admin = await register(page.request, "admin");
    const candidate = await register(context.request, "candidate");
    execFileSync("pnpm", ["--filter", "@resumepilot/api", "admin:provision", admin.login.email],
      { cwd: root, timeout: 25_000, stdio: "pipe" });
    await expect(await context.request.post("/api/auth/login", { headers, data: candidate.login })).toBeOK();
    const candidatePage = await context.newPage();
    await candidatePage.goto("/admin");
    await expect(candidatePage.getByText("Platform administrator access is required.")).toBeVisible();
    await candidatePage.goto("/settings");
    const feedback = `Synthetic feedback ${reference}`;
    await candidatePage.getByLabel("What could we improve?").fill(feedback);
    await candidatePage.getByRole("button", { name: "Send feedback" }).click();
    await expect(candidatePage.getByText("Feedback sent.", { exact: true })).toBeVisible();

    const resume = await db.resume.create({ data: { userId: candidate.id, fileName: "Synthetic.pdf", fileSize: 5, extractedText: "Private synthetic content" } });
    const job = await db.resumeAnalysisJob.create({ data: {
      resumeId: resume.id, requestId: randomUUID(), provider: "fake", editVersion: 0, generationVersion: 0,
      state: "failed", attempts: 2, failure: "provider_timeout", finishedAt: new Date(),
    } });
    await db.aiProviderAttempt.create({ data: { jobId: job.id, claim: 2, task: "resume analysis", provider: "fake",
      model: "fake-v1", promptVersion: "resume-extraction.v1", outcome: "failed", durationMs: 140 } });
    await page.goto("/login");
    await page.getByLabel("Email").fill(admin.login.email);
    await page.getByLabel("Password", { exact: true }).fill(admin.login.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /Account menu/ }).click();
    await page.getByRole("link", { name: "Platform operations" }).click();
    const failure = page.getByRole("listitem").filter({ hasText: job.id });
    await expect(failure).toContainText("Provider timeout");
    await expect(failure).toContainText("2 attempts");
    await page.getByRole("combobox", { name: /^Task/ }).selectOption("resume analysis");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByText("API responses", { exact: true }).locator("..").getByText("Unavailable")).toBeVisible();
    await expect(failure).toBeVisible();
    await expect(page.getByText("Private synthetic content")).toHaveCount(0);
    const entry = page.getByRole("listitem").filter({ hasText: feedback });
    await entry.getByLabel("Feedback status").selectOption("resolved");
    await entry.getByRole("button", { name: "Save status" }).click();
    await page.getByLabel("Filter feedback").selectOption("resolved");
    await expect(entry).toContainText("Resolved");
    await page.getByRole("button", { name: "Pause feedback" }).click();
    await expect(page.getByRole("button", { name: "Enable feedback" })).toBeVisible();
    const audit = page.getByRole("listitem").filter({ hasText: "feature flag changed" }).filter({ hasText: "candidateFeedback" });
    await expect(audit).toContainText("from: true");
    await expect(audit).toContainText("to: false");
    await expect(audit).toContainText(admin.id);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  } finally {
    await context.close();
    try {
      await db.operationsAudit.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { target: { in: ids } }] } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
      if (priorFlag) await db.operationsFlag.upsert({ where: { key: priorFlag.key }, create: priorFlag, update: priorFlag });
      else await db.operationsFlag.deleteMany({ where: { key: "candidateFeedback" } });
    } finally { await db.$disconnect(); }
  }
});
