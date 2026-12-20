import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("match coverage exposes the same values on hover, focus and in its data table", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/sample-comparison");
  const chart = page.getByRole("group", { name: "Match coverage by requirement group" });
  const required = chart.getByRole("button", { name: "Required skills: 50% covered" });
  await required.hover();
  await expect(chart.getByRole("tooltip")).toHaveText("Required skills: 50% covered");
  await page.mouse.move(0, 0);
  await required.focus();
  await expect(chart.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chart.getByRole("tooltip")).toHaveCount(0);
  await expect(required).toBeFocused();
  await expect(chart.getByRole("table")).toContainText("Excluded");
  await expect(chart.getByRole("button", { name: /Experience/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("dashboard shows recorded score and analytics data with motion disabled", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const account = { email: `charts-${randomUUID()}@example.test`, password: "Synthetic-Chart-2026" };
  await expect(await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Chart Candidate" } })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data: account })).toBeOK();
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const resume = await page.request.post("/api/resumes", { headers, multipart: { file: { buffer, name: "Chart.pdf", mimeType: "application/pdf" } } });
  await expect(resume).toBeOK();
  const { id: resumeId } = await resume.json();
  await expect(await page.request.post(`/api/resumes/${resumeId}/analysis`, { headers, data: { consent: true, provider: "fake" } })).toBeOK();
  const scores = [];
  for (const [title, skill] of [["Chart Backend", "JavaScript"], ["Chart Operations", "Kotlin"]]) {
    const job = await page.request.post("/api/jobs", { headers, data: { title, description: "Synthetic listing", requiredSkills: [skill] } });
    await expect(job).toBeOK();
    const { id: jobId } = await job.json();
    const selection = { resumeId, jobId, jobSource: "private" };
    const comparison = await page.request.post("/api/compare", { headers, data: selection });
    await expect(comparison).toBeOK();
    const { comparisonToken, score } = await comparison.json();
    expect(score).not.toBeNull();
    scores.push(score);
    await expect(await page.request.post("/api/saved-analyses", { headers, data: {
      ...selection, comparisonToken, requestId: randomUUID(),
    } })).toBeOK();
  }
  await page.route("**/api/dashboard/application-analytics", (route) => route.fulfill({ json: {
    minimum: 5, totals: { tracked: 5, applied: 1, interviewed: 0, offers: 0 },
    trend: [{ month: "2026-01", tracked: 2, applied: 1, interviewed: 0, offers: 0 },
      { month: "2026-02", tracked: 3, applied: 0, interviewed: 0, offers: 0 }],
    conversions: {
      trackedToApplied: { count: 1, denominator: 5, percent: 20 },
      appliedToInterview: { count: 0, denominator: 1, percent: null },
      interviewToOffer: { count: 0, denominator: 0, percent: null },
    },
  } }));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  const history = page.getByRole("group", { name: "Saved comparison score history" });
  await expect(history.getByRole("table")).toContainText(`${scores[0]}%`);
  const firstPoint = history.getByRole("button", { name: /Chart Backend/ });
  await firstPoint.focus();
  await expect(history.getByRole("tooltip")).toContainText(`${scores[0]}%`);
  await expect(history.locator(".chart-draw")).toHaveCSS("animation-name", "none");
  await expect(page.getByText(/2 reports on this page · First/)).toBeVisible();

  const funnel = page.getByRole("group", { name: "Recorded application conversions" });
  await funnel.getByRole("button", { name: /Tracked to Applied/ }).focus();
  await expect(funnel.getByRole("tooltip")).toContainText("20% (1 of 5)");
  await expect(funnel.getByRole("table")).toContainText("Small sample");
  await expect(funnel.getByRole("button", { name: /Applied to Interview/ })).toHaveCount(0);
  const trend = page.getByRole("group", { name: "Applications tracked by month" });
  await trend.getByRole("button", { name: "Feb 2026: 3" }).focus();
  await expect(trend.getByRole("tooltip")).toHaveText("Feb 2026: 3");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
