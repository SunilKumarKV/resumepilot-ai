import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const password = "Synthetic-Fresher-Demo-2026";
const maxPdfSize = 5 * 1024 * 1024;

async function signUpAndSignIn(page, name) {
  const email = `smoke-${randomUUID()}@example.test`;
  await page.goto("/register");
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sign in with your email and password." })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  return email;
}

async function addSkill(page, name) {
  await page.getByRole("button", { name: "Add entry to Skills", exact: true }).click();
  await page.getByLabel("Entry name").fill(name);
  await page.getByRole("button", { name: "Save correction", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Correction saved." })).toBeVisible();
}

async function editSkill(page, oldName, newName) {
  await page.getByRole("button", { name: `Edit ${oldName}`, exact: true }).click();
  await page.getByLabel("Entry name").fill(newName);
  await page.getByRole("button", { name: "Save correction", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Correction saved." })).toBeVisible();
}

test("resume review, recommendations, comparison, and private saved report", async ({ page, browser, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await test.step("check health and ready through the web proxy", async () => {
    for (const [path, status] of [["health", "ok"], ["ready", "ready"]]) {
      const expected = path === "health"
        ? { status, ai: { configured: process.env.E2E_BASE_URL ? expect.any(Boolean) : false } }
        : { status };
      const proxied = await page.request.get(`/api/${path}`);
      await expect(proxied).toBeOK();
      expect(await proxied.json()).toEqual(expected);
      if (process.env.E2E_API_BASE_URL) {
        const direct = await page.request.get(new URL(`/${path}`, process.env.E2E_API_BASE_URL).href);
        await expect(direct).toBeOK();
        expect(await direct.json()).toEqual(expected);
      }
    }
  });

  await test.step("sign up and verify the session cookie and Origin protection", async () => {
    const email = await signUpAndSignIn(page, "Synthetic Demo Candidate");
    const me = await page.request.get("/api/auth/me");
    await expect(me).toBeOK();
    expect(await me.json()).toMatchObject({ email });
    const secure = origin.startsWith("https://");
    const session = (await page.context().cookies(origin)).find(({ name }) =>
      name === (secure ? "__Host-resumepilot_session" : "resumepilot_session"),
    );
    expect(session).toMatchObject({ httpOnly: true, secure, sameSite: "Lax", path: "/" });
    const rejected = await page.request.post("/api/auth/logout", { headers: { Origin: "https://unexpected.example.test" } });
    expect(rejected.status()).toBe(403);
  });

  const filename = "Synthetic demo resume.pdf";
  let resumeId;
  await test.step("upload a 5 MiB synthetic PDF and review fake analysis", async () => {
    await page.getByRole("link", { name: "Resumes", exact: true }).click();
    const pdf = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
    const offset = pdf.lastIndexOf("startxref");
    expect(offset).toBeGreaterThan(0);
    // Pad before startxref so all original PDF offsets remain valid.
    const buffer = Buffer.concat([
      pdf.subarray(0, offset), Buffer.alloc(maxPdfSize - pdf.length, 0x20), pdf.subarray(offset),
    ]);
    await page.getByLabel("Resume file").setInputFiles({ name: filename, mimeType: "application/pdf", buffer });
    await page.getByRole("button", { name: "Upload resume", exact: true }).click();
    await expect(page.getByText("Resume uploaded.", { exact: true })).toBeVisible();

    const resumes = await page.request.get("/api/resumes");
    await expect(resumes).toBeOK();
    const saved = (await resumes.json()).find(({ fileName }) => fileName === filename);
    expect(saved.fileSize).toBe(maxPdfSize);
    resumeId = saved.id;

    await page.getByRole("button", { name: `Preview ${filename}`, exact: true }).click();
    await expect(page.getByRole("region", { name: "Resume analysis" }).getByText(/^Test mode\. Resume analysis runs locally\./)).toBeVisible();
    const accepted = page.waitForResponse((response) => /\/analysis\/jobs$/.test(response.url()) && response.request().method() === "POST");
    await page.getByRole("button", { name: "Analyze Resume", exact: true }).click();
    const enqueue = await accepted;
    expect(enqueue.status()).toBe(202);
    const { id: jobId } = await enqueue.json();
    await page.reload();
    await expect(page.getByText("Analysis ready for review.", { exact: true })).toBeVisible();
    const status = await page.request.get(`/api/v1/analysis-jobs/${jobId}`);
    expect(await status.json()).toMatchObject({ state: "succeeded" });
    const projects = page.getByRole("region", { name: "Projects", exact: true });
    await expect(projects.getByText("Campus timetable app", { exact: true })).toBeVisible();
    await expect(projects.getByText("Project: Campus timetable app", { exact: true })).toBeVisible();
    await addSkill(page, "JS");
    await addSkill(page, "React");
    await editSkill(page, "JS", "JavaScript");
  });

  const result = page.getByRole("region", { name: "Resume-to-job match", exact: true });
  await test.step("check parity between Compare and Recommendations and inspect Git evidence gap", async () => {
    await page.getByRole("link", { name: "Compare a resume and job", exact: true }).click();
    await page.getByLabel("Resume", { exact: true }).selectOption(resumeId);
    await page.getByLabel("Job", { exact: true }).selectOption({ label: "Junior Developer" });
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(result.getByText("50%", { exact: true })).toBeVisible();
    const gap = result.getByRole("region", { name: "Prioritized skill gaps", exact: true });
    await expect(gap.getByRole("region", { name: "Required skills", exact: true }).getByText("Git", { exact: true })).toBeVisible();

    await page.goto("/recommendations?practice=true");
    await page.getByLabel("Resume", { exact: true }).selectOption(resumeId);
    const top = page.getByRole("list", { name: "Ranked sample jobs", exact: true }).getByRole("article").first();
    await expect(top.getByRole("heading", { name: "Junior Developer", exact: true })).toBeVisible();
    await expect(top.getByText("50%", { exact: true })).toBeVisible();
    await expect(top.getByText("1 of 2 required skills matched", { exact: true })).toBeVisible();
    await top.getByRole("link", { name: "Compare Junior Developer", exact: true }).click();
    await expect(result.getByText("50%", { exact: true })).toBeVisible();
  });

  let reportUrl;
  let reportId;
  await test.step("save and reopen the analysis, then rerun it after editing a scored skill", async () => {
    await page.getByRole("button", { name: "Save Analysis", exact: true }).click();
    await page.getByRole("link", { name: "Open saved report", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/[a-f0-9-]+$/);
    reportUrl = page.url();
    reportId = new URL(reportUrl).pathname.split("/").at(-1);
    await expect(result.getByText("50%", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to dashboard", exact: true }).click();
    await page.getByRole("link", { name: "Junior Developer", exact: true }).click();
    await expect(page).toHaveURL(reportUrl);

    await page.goto(`/resumes?resumeId=${resumeId}#resume-analysis`);
    await editSkill(page, "React", "Git");
    await page.goto(reportUrl);
    await expect(result.getByText("50%", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Run Again", exact: true }).click();
    await expect(result.getByText("78%", { exact: true })).toBeVisible();
    await page.goto(reportUrl);
    await expect(result.getByText("50%", { exact: true })).toBeVisible();
  });

  await test.step("sign out and verify a different candidate cannot open the report", async () => {
    await page.goto("/profile");
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto(reportUrl);
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.request.get(`/api/saved-analyses/${reportId}`)).status()).toBe(401);

    const other = await browser.newContext({ baseURL });
    try {
      const otherPage = await other.newPage();
      await signUpAndSignIn(otherPage, "Synthetic Second Candidate");
      expect((await otherPage.request.get(`/api/saved-analyses/${reportId}`)).status()).toBe(404);
      const report = await otherPage.goto(reportUrl);
      expect(report?.status()).toBe(404);
      await expect(otherPage.getByRole("region", { name: "Resume-to-job match", exact: true })).toHaveCount(0);
    } finally {
      await other.close();
    }
  });
});
