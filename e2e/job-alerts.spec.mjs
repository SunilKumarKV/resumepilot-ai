import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test.skip(Boolean(process.env.E2E_BASE_URL), "Runs the notification worker against the local synthetic database.");

test("saves a live search, receives a match, and tracks an exact resume without implicitly applying", async ({ page, browser, baseURL }) => {
  const run = randomUUID();
  const coordinator = await browser.newPage({ baseURL });
  const root = fileURLToPath(new URL("../", import.meta.url));
  const headers = { Origin: new URL(baseURL).origin };
  const password = "Synthetic-Job-Alerts-2026";
  const studentEmail = `alert-student-${run}@example.test`;
  const coordinatorEmail = `alert-coordinator-${run}@example.test`;
  async function signIn(browserPage, email) {
    const registered = await browserPage.request.post("/api/auth/register", {
      headers, data: { email, password, displayName: "Synthetic Alerts" },
    });
    expect(registered.status()).toBe(201);
    await expect(await browserPage.request.post("/api/auth/login", { headers, data: { email, password } })).toBeOK();
  }

  try {
    await signIn(coordinator, coordinatorEmail);
    await signIn(page, studentEmail);
    execFileSync("pnpm", ["--filter", "@resumepilot/api", "placement:provision", `alerts-${run}`, "Synthetic Alerts Campus", coordinatorEmail], {
      cwd: root, timeout: 20_000, stdio: "pipe",
    });
    const memberships = await coordinator.request.get("/api/placement/memberships").then((response) => response.json());
    const cellId = memberships[0].cell.id;
    const invite = await coordinator.request.post(`/api/placement/cells/${cellId}/invitations`, { headers, data: { email: studentEmail } });
    expect(invite.status()).toBe(201);
    await expect(await page.request.post("/api/placement/join", { headers, data: { token: (await invite.json()).token } })).toBeOK();

    await page.goto("/placement");
    await page.getByLabel("Search title, company, or skills").fill("SQL");
    await page.getByRole("button", { name: "Search live jobs" }).click();
    await expect(page).toHaveURL(/q=SQL/);
    await page.getByLabel("Search name", { exact: true }).fill("Junior SQL search");
    await page.getByRole("button", { name: "Save current search" }).click();
    await expect(page.getByText("Search saved.")).toBeVisible();
    await expect(page.getByLabel("Job alert digest")).toHaveValue("");
    await page.getByLabel("Job alert digest").selectOption("daily");
    await page.getByLabel("Timezone").fill("Asia/Kolkata");
    await page.getByRole("button", { name: "Save search settings" }).click();
    await expect(page.getByText("Saved search updated.")).toBeVisible();
    await page.getByRole("link", { name: "Open saved search" }).click();
    await expect(page.getByLabel("Search title, company, or skills")).toHaveValue("SQL");

    const url = "https://careers.example.test/synthetic-role";
    const created = await coordinator.request.post(`/api/placement/cells/${cellId}/jobs`, { headers, data: {
      title: "SQL trainee", description: "Synthetic listing", requiredSkills: ["SQL"], applicationUrl: url,
    } });
    expect(created.status()).toBe(201);
    const job = await created.json();
    await expect(await coordinator.request.patch(`/api/placement/cells/${cellId}/jobs/${job.id}/status`, {
      headers, data: { status: "published" },
    })).toBeOK();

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
    await page.getByRole("link", { name: "SQL trainee" }).click();
    await page.getByRole("button", { name: "Track Job" }).click();
    await page.getByRole("link", { name: "Open Applications" }).click();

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

    await page.reload();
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
  } finally {
    await coordinator.close();
  }
});
