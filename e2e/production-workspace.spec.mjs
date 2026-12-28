import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const screenshots = process.env.E2E_SCREENSHOTS_DIR;
const fixture = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
const password = "Synthetic-Workspace-2026";

async function candidate(page, baseURL) {
  const headers = { Origin: new URL(baseURL).origin };
  const email = `workspace-${randomUUID()}@example.test`;
  const registered = await page.request.post("/api/auth/register", {
    headers, data: { email, password, displayName: "Synthetic Candidate" },
  });
  expect(registered.status()).toBe(201);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  return headers;
}

test("publishes only public metadata and keeps the mobile landing page keyboard accessible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page).toHaveTitle(/ResumePilot AI.*Resume analysis/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Know what to improve before you apply.");
  await expect(page.getByRole("link", { name: "Analyze your resume" })).toHaveCount(1);
  const icon = await page.locator('link[rel="icon"]').first().getAttribute("href");
  const favicon = await page.request.get(new URL(icon, page.url()).href);
  expect(favicon.ok()).toBeTruthy();
  expect(favicon.headers()["content-type"]).toContain("image/png");
  const social = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(social).toContain("/opengraph-image");
  const preview = await page.request.get(new URL(social).pathname);
  expect(preview.ok()).toBeTruthy();
  expect(preview.headers()["content-type"]).toContain("image/png");
  if (screenshots) await writeFile(join(screenshots, "link-preview.png"), await preview.body());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.WEB_INDEXABLE === "true" && process.env.PUBLIC_SITE_URL && !process.env.E2E_BASE_URL) {
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(new URL(canonical).href).toBe(new URL(process.env.PUBLIC_SITE_URL).href);
    const sitemap = await page.request.get("/sitemap.xml");
    const xml = await sitemap.text();
    expect(xml).toContain(`<loc>${new URL(process.env.PUBLIC_SITE_URL).origin}/</loc>`);
    expect(xml).toContain(`<loc>${new URL(process.env.PUBLIC_SITE_URL).origin}/privacy</loc>`);
    expect(xml).not.toContain("/sample-comparison");
    expect(xml.match(/<loc>/g)).toHaveLength(2);
  } else if (!process.env.E2E_BASE_URL) {
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "ResumePilot AI" }).first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Color theme" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Analyze your resume" })).toBeFocused();
  if (screenshots && await page.locator("figure img").evaluate((img) => img.complete && img.naturalWidth > 0)) {
    await page.getByRole("heading", { level: 1 }).click();
    await page.screenshot({ path: join(screenshots, "home-mobile.png"), fullPage: true, animations: "disabled" });
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.screenshot({ path: join(screenshots, "home-desktop.png"), fullPage: true, animations: "disabled" });
  }
  await page.getByRole("link", { name: "Analyze your resume" }).click();
  await expect(page).toHaveURL(/\/register\?next=resumes$/);
});

test("dashboard progress and totals come from the signed-in account and separate practice", async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 1160, height: 744 });
  const headers = await candidate(page, baseURL);
  const totals = () => page.getByRole("term").locator("xpath=..");
  async function count(label, value) {
    await expect(totals().filter({ has: page.getByRole("link", { name: label, exact: true }) })
      .getByRole("definition")).toHaveText(String(value));
  }
  await page.goto("/dashboard");
  await expect(page).toHaveTitle("Dashboard | ResumePilot AI");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  expect((await page.request.get("/dashboard")).headers()["x-robots-tag"]).toContain("noindex");
  await expect(page.getByRole("link", { name: "Upload a resume", exact: true })).toBeVisible();
  await count("Uploaded resumes", 0);
  await count("Live applications", 0);

  const upload = await page.request.post("/api/resumes", {
    headers, multipart: { file: { name: "Synthetic MCA Resume.pdf", mimeType: "application/pdf", buffer: fixture } },
  });
  expect(upload.status()).toBe(201);
  const { id: resumeId, createdAt } = await upload.json();
  await page.reload();
  await expect(page.getByRole("link", { name: "Review resume", exact: true })).toBeVisible();
  await expect(await page.request.post(`/api/resumes/${resumeId}/analysis`, {
    headers, data: { consent: true, provider: "fake" },
  })).toBeOK();
  await page.reload();
  await expect(page.getByRole("link", { name: "Start a comparison", exact: true })).toBeVisible();

  const privateJob = await page.request.post("/api/jobs", {
    headers, data: { title: "Junior Web Developer", company: "Example Studio",
      description: "Synthetic role for the production UI test.", requiredSkills: ["Git"], preferredSkills: [] },
  });
  expect(privateJob.status()).toBe(201);
  const { id: jobId } = await privateJob.json();
  const selection = { jobId, resumeId, jobSource: "private" };
  const compared = await page.request.post("/api/compare", { headers, data: selection });
  expect(compared.status()).toBe(200);
  const { comparisonToken } = await compared.json();
  const saved = await page.request.post("/api/saved-analyses", {
    headers, data: { ...selection, comparisonToken, requestId: randomUUID() },
  });
  expect(saved.status()).toBe(200);

  const catalog = await page.request.get("/api/job-catalog").then((reply) => reply.json());
  const sample = catalog.find(({ title }) => title === "Junior Developer");
  expect(sample).toBeTruthy();
  const copied = await page.request.post(`/api/job-catalog/${sample.id}/copy`, { headers });
  expect(copied.status()).toBe(201);
  const { id: copiedId, practice } = await copied.json();
  expect(practice).toBe(true);
  for (const [tracked, jobSource] of [[jobId, "private"], [sample.id, "sample"], [copiedId, "private"]]) {
    await expect(await page.request.post("/api/applications", {
      headers, data: { jobId: tracked, jobSource, requestId: randomUUID() },
    })).toBeOK();
  }
  const summaryResponse = await page.request.get("/api/dashboard/summary");
  expect(summaryResponse.headers()["cache-control"]).toBe("private, no-store");
  const summary = await summaryResponse.json();
  expect(summary.activity.find(({ id }) => id === resumeId)?.date).toBe(createdAt);
  expect(summary.counts).toEqual({
    resumes: 1, savedAnalyses: 1, liveApplications: 1, practiceApplications: 2,
  });
  await page.reload();
  await expect(page.getByRole("link", { name: "Open latest report" })).toBeVisible();
  await count("Uploaded resumes", 1);
  await count("Saved comparisons", 1);
  await count("Live applications", 1);
  await count("Practice applications", 2);
  await expect(page.getByRole("region", { name: "Recent activity" }).getByText("Junior Web Developer")).toBeVisible();
  await expect(page.getByRole("region", { name: "Recent activity" }).getByText("Junior Developer", { exact: true })).toHaveCount(0);
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, "dashboard-preview.png"), animations: "disabled" });
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.screenshot({ path: join(screenshots, "dashboard-desktop.png"), fullPage: true, animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (screenshots) await page.screenshot({ path: join(screenshots, "dashboard-mobile.png"), fullPage: true, animations: "disabled" });
  await page.getByRole("link", { name: "Open latest report" }).click();
  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const download = await downloadReady;
  expect(download.suggestedFilename()).toMatch(/^resumepilot-analysis-[a-f0-9-]+\.pdf$/);
  expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe("%PDF-");


  const otherContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await candidate(other, baseURL);
    await other.goto("/dashboard");
    await expect(other.getByRole("link", { name: "Upload a resume", exact: true })).toBeVisible();
    await expect(other.getByText("Synthetic MCA Resume.pdf")).toHaveCount(0);
    const response = await other.request.get("/api/dashboard/summary");
    expect((await response.json()).counts).toEqual({ resumes: 0, savedAnalyses: 0, liveApplications: 0, practiceApplications: 0 });
    await other.setViewportSize({ width: 390, height: 844 });
    const resumesLink = other.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Resumes" });
    await resumesLink.focus();
    await expect(resumesLink).toBeFocused();
    await expect(resumesLink).toHaveCSS("outline-style", "solid");
    await other.keyboard.press("Enter");
    await expect(other.getByRole("heading", { name: "Resumes", exact: true })).toBeVisible();
    await other.getByLabel("Resume file").setInputFiles({
      name: "Synthetic Mobile Resume.pdf", mimeType: "application/pdf", buffer: fixture,
    });
    await other.getByRole("button", { name: "Upload resume" }).focus();
    await other.keyboard.press("Enter");
    await expect(other.getByRole("button", { name: "Preview Synthetic Mobile Resume.pdf" })).toBeVisible();

  } finally {
    await otherContext.close();
  }
});
