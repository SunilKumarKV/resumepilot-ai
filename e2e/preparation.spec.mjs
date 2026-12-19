import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

import { DatabaseService } from "../apps/api/dist/database/database.module.js";

test.skip(Boolean(process.env.E2E_BASE_URL), "Requires the local fake AI worker.");

test("prepares a live application from PDF intake through interview practice", async ({ page, baseURL }) => {
  const env = fileURLToPath(new URL("../.env", import.meta.url));
  if (!process.env.DATABASE_URL && existsSync(env)) loadEnvFile(env);
  const db = new DatabaseService({ DATABASE_URL: process.env.DATABASE_URL });
  const marker = randomUUID().slice(0, 8);
  const title = `Synthetic release engineer ${marker}`;
  let ownerId, listingId;
  try {
    const headers = { Origin: new URL(baseURL).origin };
    const credentials = { email: `preparation-${randomUUID()}@example.test`, password: "Synthetic-Preparation-38" };
    expect((await page.request.post("/api/auth/register", { headers, data: { ...credentials, displayName: "Synthetic candidate" } })).status()).toBe(201);
    await expect(await page.request.post("/api/auth/login", { headers, data: credentials })).toBeOK();
    const { id } = await page.request.get("/api/auth/me").then((response) => response.json());
    ownerId = id;
    const listing = await db.campusJob.create({ data: {
      title, description: "Synthetic React role for local release verification.", requiredSkills: ["React", "Git"],
      status: "published", provider: "release-preparation-fixture", externalId: marker,
    } });
    listingId = listing.id;
    const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
    const uploaded = await page.request.post("/api/resumes", { headers, multipart: {
      file: { name: "Synthetic preparation.pdf", mimeType: "application/pdf", buffer },
    } });
    expect(uploaded.status()).toBe(201);
    const { id: resumeId } = await uploaded.json();
    const analysis = `/api/resumes/${resumeId}/analysis`;
    await page.goto(`/resumes?resumeId=${resumeId}#resume-analysis`);
    const readiness = page.getByRole("region", { name: "ATS Readiness" });
    await expect(readiness.getByText(/Coverage [0-9]+ of [0-9]+ points/)).toBeVisible();
    const enqueue = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/analysis/jobs"));
    await page.getByRole("button", { name: "Analyze Resume", exact: true }).click();
    const accepted = await enqueue;
    expect(accepted.status()).toBe(202);
    await expect(page.getByText("Analysis ready for review.", { exact: true })).toBeVisible();
    const profile = await page.request.get(analysis).then((response) => response.json());
    await expect(await page.request.patch(analysis, { headers, data: {
      editVersion: profile.editVersion,
      edits: { ...profile.edits,
        skills: { hidden: [], entries: [{ id: randomUUID(), name: "React", details: null }] },
        projects: { hidden: [], entries: [{ id: randomUUID(), name: "Campus timetable", details: "Built a React schedule view" }] },
      },
    } })).toBeOK();
    await page.goto("/placement");
    await page.getByLabel("Search title, company, or skills").fill(marker);
    await page.getByRole("button", { name: "Search live jobs" }).click();
    await page.getByRole("link", { name: `Compare with ${title}` }).click();
    await page.getByLabel("Resume", { exact: true }).selectOption(resumeId);
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(page.getByRole("region", { name: "Resume-to-job match" })).toBeVisible();
    await page.getByRole("link", { name: "Prepare for this match" }).click();
    await page.getByRole("button", { name: "Open preparation plan" }).click();
    await expect(page).toHaveURL(/\/preparation\?id=/);
    const flow = new URL(page.url()).searchParams.get("id");
    await expect(page.getByRole("region", { name: "Resume-to-job match" })).toBeVisible();
    const tailoring = page.getByRole("region", { name: "Tailoring" });
    await expect(tailoring.getByText("Waiting for review")).toBeVisible();
    await tailoring.getByRole("button", { name: "Approve tailoring" }).click();
    await expect(tailoring.getByText("Completed", { exact: true })).toBeVisible();
    await tailoring.getByRole("checkbox", { name: /Accept summary/ }).check();
    await tailoring.getByRole("button", { name: "Save accepted edits as a new version" }).click();
    await expect(page.getByText("Saved a new resume version.", { exact: true })).toBeVisible();
    const revised = await page.request.get(`/api/workflows/${flow}`).then((response) => response.json());
    expect(revised.resumeId).not.toBe(resumeId);
    const editor = await page.request.get(`/api/resume-editor/${revised.resumeId}`).then((response) => response.json());
    expect(editor.immutable).toBe(true);
    expect(editor.summary).toMatch(/Relevant (skill|background)/);
    await page.reload();
    await tailoring.getByRole("link", { name: "Open the saved version" }).click();
    const exportEvent = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download resume PDF" }).click();
    const exported = await exportEvent;
    expect((await readFile(await exported.path())).subarray(0, 5).toString()).toBe("%PDF-");

    await page.goto(`/compare?resumeId=${revised.resumeId}&jobId=${listingId}&jobSource=campus`);
    await page.getByRole("button", { name: "Track Job" }).click();
    await page.getByRole("link", { name: "Open Applications" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.getByRole("combobox", { name: "Resume version", exact: true }).selectOption(revised.resumeId);
    await expect(page.getByRole("status").filter({ hasText: "Application updated." })).toBeVisible();
    await page.getByRole("combobox", { name: "Stage", exact: true }).selectOption("interview");
    await expect(page.getByRole("region", { name: "Interview", exact: true }).getByRole("heading", { name: title })).toBeVisible();

    await page.goto(`/preparation?id=${flow}`);

    const interview = page.getByRole("region", { name: "Interview practice" });
    await interview.getByRole("button", { name: "Approve interview practice" }).click();
    await expect(interview.getByText("Completed", { exact: true })).toBeVisible();
    await expect(interview.getByText(/Source · Campus timetable/).first()).toBeVisible();
    const answers = interview.getByText("Reveal suggested points", { exact: true });
    await expect(answers).toHaveCount(5);
    for (const answer of await answers.all()) await answer.click();
    await expect(interview.locator("details[open]")).toHaveCount(5);
    await page.reload();
    await expect(interview.getByText("Completed", { exact: true })).toBeVisible();
  } finally {
    try {
      if (ownerId) await db.user.delete({ where: { id: ownerId } });
      if (listingId) await db.campusJob.delete({ where: { id: listingId } });
    } finally { await db.$disconnect(); }
  }
});
