import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test.skip(Boolean(process.env.E2E_BASE_URL), "Runs the notification worker against the local synthetic database.");

test("saves a live search, receives a match, and tracks an exact resume without implicitly applying", async ({ page, baseURL }) => {
  const run = randomUUID();
  const fixtureDirectory = await mkdtemp(join(tmpdir(), "rp-job-feed-"));
  const root = fileURLToPath(new URL("../", import.meta.url));
  const headers = { Origin: new URL(baseURL).origin };
  const password = "Synthetic-Job-Alerts-2026";
  const studentEmail = `alert-student-${run}@example.test`;
  async function signIn(browserPage, email) {
    const registered = await browserPage.request.post("/api/auth/register", {
      headers, data: { email, password, displayName: "Synthetic Alerts" },
    });
    expect(registered.status()).toBe(201);
    await expect(await browserPage.request.post("/api/auth/login", { headers, data: { email, password } })).toBeOK();
  }

  try {
    await signIn(page, studentEmail);

    await page.goto("/placement");
    await page.getByLabel("Search title, company, or skills").fill(run);
    await page.getByRole("button", { name: "Search live jobs" }).click();
    await expect(page).toHaveURL(new RegExp(`q=${run}`));
    await page.getByLabel("Search name", { exact: true }).fill("Junior SQL search");
    await page.getByRole("button", { name: "Save current search" }).click();
    await expect(page.getByText("Search saved.")).toBeVisible();
    await expect(page.getByLabel("Job alert digest")).toHaveValue("");
    await page.getByLabel("Job alert digest").selectOption("daily");
    await page.getByLabel("Timezone").fill("Asia/Kolkata");
    await page.getByRole("button", { name: "Save search settings" }).click();
    await expect(page.getByText("Saved search updated.")).toBeVisible();
    await page.getByRole("link", { name: "Open saved search" }).click();
    await expect(page.getByLabel("Search title, company, or skills")).toHaveValue(run);

    const url = "https://careers.example.test/synthetic-role";
    const title = `SQL trainee ${run}`;
    async function sync(status) {
      const path = join(fixtureDirectory, "feed.json");
      await writeFile(path, JSON.stringify([{ complete: true, errors: [], listings: [{
        externalId: run, status,
        listing: { title, description: "Synthetic fixture", requiredSkills: ["SQL"], applicationUrl: url },
      }] }]));
      expect(execFileSync("pnpm", ["--filter", "@resumepilot/api", "jobs:sync-fixture", path], {
        cwd: root, timeout: 15_000, encoding: "utf8", env: { ...process.env, NODE_ENV: "test", JOB_SOURCE_FIXTURES: "true" },
      })).toContain('"outcome":"complete"');
    }
    await sync("open");

    const [search] = await page.request.get("/api/saved-job-searches").then((response) => response.json());
    // Make this one opted-in digest due without relaxing the HTTP scheduler contract.
    execFileSync("node", ["--env-file-if-exists=../../.env", "--input-type=module", "-e", `
      import { PrismaPg } from "@prisma/adapter-pg";
      import { PrismaClient } from "./dist/generated/prisma/client.js";
      const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
      try {
        await db.savedJobSearch.update({ where: { id: process.argv[1] }, data: { nextCheckAt: new Date(Date.now() - 60000) } });
      } finally { await db.$disconnect(); }
    `, search.id], {
      cwd: fileURLToPath(new URL("../apps/api/", import.meta.url)), timeout: 10_000,
    });
    expect(execFileSync("pnpm", ["--filter", "@resumepilot/api", "alerts:run"], {
      cwd: root, timeout: 15_000, encoding: "utf8",
    })).toContain("1 new matches");

    await page.getByRole("link", { name: "Job alerts", exact: true }).click();
    await page.getByRole("link", { name: title }).click();
    await expect(page.getByText(/Synthetic feed ·/)).toBeVisible();

    const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
    const uploaded = await page.request.post("/api/resumes", { headers, multipart: {
      file: { name: "Synthetic SQL resume.pdf", mimeType: "application/pdf", buffer },
    } });
    expect(uploaded.status()).toBe(201);
    const { id: resumeId } = await uploaded.json();
    const analysisPath = `/api/resumes/${resumeId}/analysis`;
    const profile = await page.request.get(analysisPath).then((response) => response.json());
    await expect(await page.request.patch(analysisPath, { headers, data: {
      editVersion: profile.editVersion,
      edits: { ...profile.edits, skills: { hidden: [], entries: [{ id: randomUUID(), name: "SQL", details: null }] } },
    } })).toBeOK();

    await page.getByRole("link", { name: `Compare with ${title}` }).click();
    await page.getByLabel("Resume", { exact: true }).selectOption(resumeId);
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    const match = page.getByRole("region", { name: "Resume-to-job match" });
    await expect(match.getByText("100%", { exact: true }).first()).toBeVisible();
    const ranked = await page.request.get(`/api/live-recommendations?resumeId=${resumeId}&q=${run}`);
    await expect(ranked).toBeOK();
    const [recommendation] = (await ranked.json()).matches;
    expect(recommendation).toMatchObject({ title, score: 100, source: "Synthetic feed", applicationUrl: url });
    await page.getByRole("button", { name: "Save Analysis" }).click();
    const report = await page.getByRole("link", { name: "Open saved report" }).getAttribute("href");
    await page.getByRole("button", { name: "Track Job" }).click();
    await page.getByRole("link", { name: "Open Applications" }).click();
    await expect(page.locator('[id^="DndLiveRegion"]')).toBeAttached();
    await page.getByLabel("Resume version").selectOption(resumeId);
    await expect(page.getByRole("status").filter({ hasText: "Application updated." })).toBeVisible();
    await expect(page.getByLabel("Stage", { exact: true })).toHaveValue("to_apply");
    await page.context().route(url, (route) => route.fulfill({ body: "Synthetic application source" }));
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "Apply on source" }).click();
    const source = await popup;
    await expect(source.getByText("Synthetic application source")).toBeVisible();
    await source.close();
    await expect(page.getByLabel("Stage", { exact: true })).toHaveValue("to_apply");
    const savedStage = page.waitForResponse((response) => response.request().method() === "PATCH" &&
      new URL(response.url()).pathname.startsWith("/api/applications/"));
    await page.getByRole("button", { name: "Mark as Applied" }).click();
    expect((await savedStage).status()).toBe(200);
    await expect(page.getByLabel("Stage", { exact: true })).toHaveValue("applied");
    await page.reload();
    await expect(page.getByLabel("Resume version")).toHaveValue(resumeId);
    await expect(page.getByLabel("Stage", { exact: true })).toHaveValue("applied");
    await page.getByText("Interview and outcome", { exact: true }).click();
    await page.getByLabel("Interview date and time").fill(new Date(Date.now() + 3_600_000).toISOString().slice(0, 16));
    await page.getByLabel("Interview timezone").fill("UTC");
    await page.getByLabel(/Private interview notes/).fill("Synthetic interview notes");
    await page.getByRole("button", { name: "Schedule interview" }).click();
    await expect(page.getByRole("button", { name: "Update interview" })).toBeVisible();
    await page.getByLabel("Confirmed outcome", { exact: true }).selectOption("offer_received");
    await expect(page.getByText("Offer Received 1")).toBeVisible();
    await sync("closed");
    await page.reload();
    await expect(page.getByText("No longer listed")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open original posting" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Apply on source" })).toHaveCount(0);
    await page.getByText("Interview and outcome", { exact: true }).click();
    await page.getByRole("button", { name: "Load application history" }).click();
    await expect(page.getByText("Outcome recorded: Offer Received")).toBeVisible();
    await page.goto(report);
    await expect(page.getByRole("region", { name: "Resume-to-job match" }).getByText("100%", { exact: true }).first()).toBeVisible();
  } finally {
    await rm(fixtureDirectory, { recursive: true, force: true });
  }
});
