import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test.skip(Boolean(process.env.E2E_BASE_URL), "Uses a disposable local database and synthetic jobs.");

test("Jobs navigation, results, and existing job links work on desktop and mobile", async ({ page, baseURL }) => {
  const { id: resumeId, headers } = await uploadAdvisoryResume(page, baseURL, ["Skills", "JavaScript"], "Synthetic candidate.pdf");
  const company = "Synthetic Careers Board";
  const title = "Junior JavaScript Developer · Synthetic";
  const privateTitle = "Private comparison target";
  const fixture = randomUUID();

  function listings(action) {
    return execFileSync(process.execPath, ["--env-file-if-exists=../../.env", "--input-type=module", "-e", `
      import { PrismaPg } from "@prisma/adapter-pg";
      import { PrismaClient } from "./dist/generated/prisma/client.js";
      const connectionString = process.env.DATABASE_URL;
      if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(connectionString).hostname)) throw new Error("Local fixture database required.");
      const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
      const [action, fixture, company, title] = process.argv.slice(1);
      try {
        const provider = "company:" + fixture;
        if (action === "delete") await db.campusJob.deleteMany({ where: { provider } });
        else {
          const base = { title, company, description: "Synthetic job data for the UI regression.", provider,
            requiredSkills: ["JavaScript"], applicationUrl: "https://careers.example.test/role", status: "published" };
          const recent = await db.campusJob.create({ data: { ...base, externalId: "recent", lastCheckedAt: new Date() } });
          const delayed = await db.campusJob.create({ data: { ...base, title: "Delayed role · Synthetic",
            externalId: "delayed", lastCheckedAt: new Date("2000-01-01") } });
          await db.campusJob.create({ data: { ...base, title: "Role with unspecified requirements · Synthetic",
            externalId: "unscorable", requiredSkills: [], lastCheckedAt: new Date() } });
          console.log(JSON.stringify({ recent: recent.id, delayed: delayed.id }));
        }
      } finally { await db.$disconnect(); }
    `, action, fixture, company, title], { cwd: fileURLToPath(new URL("../apps/api/", import.meta.url)), encoding: "utf8", timeout: 15_000 });
  }

  try {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto("/recommendations/live");
    await expect(page.getByRole("link", { name: "Review a resume", exact: true })).toBeVisible();
    const analysisPath = `/api/resumes/${resumeId}/analysis`;
    const profile = await page.request.get(analysisPath).then((response) => response.json());
    await expect(await page.request.patch(analysisPath, { headers, data: {
      editVersion: profile.editVersion,
      edits: { ...profile.edits, skills: { hidden: [], entries: [{ id: randomUUID(), name: "JavaScript", details: null }] } },
    } })).toBeOK();
    const { recent, delayed } = JSON.parse(listings("create"));
    const workspace = page.getByRole("navigation", { name: "Workspace", exact: true });
    await workspace.getByRole("link", { name: "Resumes", exact: true }).focus();
    await page.keyboard.press("Tab");
    const jobsNav = workspace.getByRole("link", { name: "Jobs", exact: true });
    await expect(jobsNav).toBeFocused();
    expect(await jobsNav.evaluate((element) => element.matches(":focus-visible"))).toBeTruthy();
    await page.keyboard.press("Enter");
    const filters = page.getByRole("group", { name: "Search filters" });
    const companyField = filters.getByLabel("Company", { exact: true });
    await companyField.fill("No matching company");
    await filters.getByRole("button", { name: "Search live jobs" }).click();
    await expect(page.getByText(/No live jobs match these filters/)).toBeVisible();
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(companyField).toHaveValue("");
    await companyField.fill(company);
    await filters.getByRole("button", { name: "Search live jobs" }).click();
    await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
    const shotDir = process.env.PR42_SCREENSHOTS;
    if (shotDir) await page.screenshot({ path: join(shotDir, "jobs-desktop.jpg"), type: "jpeg", quality: 84, fullPage: true, animations: "disabled" });

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(jobsNav).toBeVisible();
    expect((await jobsNav.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    if (shotDir) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: join(shotDir, "jobs-mobile.jpg"), type: "jpeg", quality: 84, animations: "disabled" });
    }
    await page.getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/placement/live/${recent}$`));
    await expect(workspace.getByRole("link", { name: "Jobs", exact: true })).toHaveAttribute("aria-current", "page");
    const compareLink = page.getByRole("link", { name: `Compare with ${title}`, exact: true });
    expect((await compareLink.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await compareLink.click();
    await page.getByLabel("Resume", { exact: true }).selectOption(resumeId);
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(page.getByRole("region", { name: "Resume-to-job match" })).toBeVisible();
    await page.getByRole("button", { name: "Track Job" }).click();
    await page.getByRole("link", { name: "Open Applications" }).click();
    await expect(page.getByText(title, { exact: true })).toBeVisible();

    await page.goto(`/placement/live/${delayed}`);
    await expect(page.getByText(/Application link paused/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Apply on company site" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Track Job" })).toBeVisible();

    await page.goto(`/recommendations/live?resumeId=${resumeId}&q=unspecified+requirements`);
    await expect(page.getByText("Eligible listings do not provide enough requirements to calculate a match.")).toBeVisible();
    await expect(page.getByLabel("Reviewed resume")).toHaveValue(resumeId);

    const saved = await page.request.post("/api/jobs", { headers, data: { title: privateTitle, description: "Private JavaScript role" } });
    await expect(saved).toBeOK();
    const { id: privateId } = await saved.json();
    await page.goto("/jobs#saved-jobs");
    let failedOnce = false;
    await page.route(`**/api/jobs/${privateId}`, (route) => {
      if (failedOnce) return route.continue();
      failedOnce = true;
      return route.fulfill({ status: 503, json: { message: "Synthetic internal diagnostic" } });
    });
    await page.getByRole("button", { name: privateTitle, exact: true }).click();
    await expect(page.getByText("The saved job could not be opened.")).toBeVisible();
    await expect(page.getByText("Synthetic internal diagnostic")).toHaveCount(0);
    await page.getByRole("button", { name: "Retry opening job" }).click();
    await expect(page.getByRole("link", { name: "Compare this job" })).toBeVisible();
    await page.goto(`/jobs?jobId=${privateId}`);
    await expect(page.getByRole("link", { name: "Compare this job" })).toBeVisible();
    await page.route(`**/api/jobs/${privateId}`, (route) => route.request().method() === "PUT"
      ? route.fulfill({ status: 503, json: {} }) : route.continue());
    const draftTitle = page.getByLabel("Job title", { exact: true });
    await draftTitle.fill("Edited private description");
    await page.getByRole("button", { name: "Save job description" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Something went wrong. Try again." })).toBeVisible();
    await expect(draftTitle).toHaveValue("Edited private description");
  } finally {
    listings("delete");
  }
});
