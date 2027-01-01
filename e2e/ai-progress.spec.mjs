import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test("resume analysis timeline follows worker states and waits for the saved profile", async ({ page, baseURL }) => {
  const name = "Progress resume.pdf";
  const { id, headers } = await uploadAdvisoryResume(page, baseURL, ["Skills", "JavaScript"], name);
  const jobId = randomUUID();
  let state;
  const job = () => ({ id: jobId, state, message: null });
  const enqueue = `**/api/v1/resumes/${id}/analysis/jobs`;
  await page.route(enqueue, (route) => {
    state = "queued";
    return route.fulfill({ status: 202, json: job() });
  });
  await page.route(`${enqueue}/latest`, (route) => route.fulfill({ json: { job: state ? job() : null } }));
  await page.route(`**/api/v1/analysis-jobs/${jobId}`, (route) => route.fulfill({ json: job() }));

  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/resumes");
  await page.getByRole("button", { name: `Preview ${name}` }).click();
  await page.getByRole("button", { name: "Analyze Resume", exact: true }).click();
  const progress = page.getByRole("list", { name: "Resume analysis progress" });
  await expect(progress.locator('[data-progress-state="queued"]')).toContainText("Queue");
  await expect(progress.locator('[data-progress-state="waiting"]').filter({ hasText: "Results available" })).toBeVisible();
  expect(await progress.textContent()).not.toContain("%");

  state = "running";
  await expect(progress.locator('[aria-current="step"]')).toContainText("Analysis job");
  await expect(page.locator(".ai-working-shimmer")).toHaveCSS("animation-name", "none");
  await expect(await page.request.post(`/api/resumes/${id}/analysis`, { headers, data: { consent: true, provider: "fake" } })).toBeOK();
  state = "succeeded";
  await expect(page.getByText("Analysis ready for review.", { exact: true })).toBeVisible();
  await expect(progress.locator('[data-progress-state="completed"]').filter({ hasText: "Results available" })).toBeVisible();
  await expect(page.locator(".ai-working-shimmer")).toHaveCount(0);
});

test("preparation reveals a completed draft and still requires approval to apply it", async ({ page, baseURL }) => {
  const { id: resumeId } = await uploadAdvisoryResume(page, baseURL, ["Projects", "Campus planner"], "Plan.pdf");
  const comparison = JSON.parse(await readFile(new URL("../apps/web/src/app/sample-comparison/sample-result.json", import.meta.url), "utf8"));
  const workflowId = randomUUID();
  const stepId = randomUUID();
  let stepState;
  let applied = 0;
  const workflow = `**/api/workflows/${workflowId}`;
  await page.route(workflow, (route) => route.fulfill({ json: {
    id: workflowId, resumeId, fileName: "Plan.pdf", jobId: comparison.job.id, jobSource: "sample", jobTitle: comparison.job.title,
    revision: "current", latestRevision: "current", cancelledAt: null, comparison, provider: "fake",
    allowance: { remaining: 2, resetsAt: "2030-01-01T00:00:00Z" },
    requirements: { required: ["JavaScript"], preferred: [], years: null },
    plan: { tailoring: [{ id: "project", text: "Built the campus planner." }], interview: [], career: [] },
    steps: stepState ? [{
      id: stepId, kind: "tailoring", revision: "current", error: null, attempts: 1, state: stepState,
      savedResumeId: applied ? resumeId : null,
      result: stepState === "completed" ? { suggestions: [{ kind: "bullet", original: "Built the campus planner.", text: "Developed the campus planner." }] } : null,
    }] : [],
  } }));
  await page.route(`${workflow}/steps/tailoring/approve`, (route) => {
    stepState = "queued";
    return route.fulfill({ json: {} });
  });
  await page.route(`${workflow}/steps/${stepId}/apply`, (route) => {
    applied++;
    return route.fulfill({ json: {} });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/preparation?id=${workflowId}`);
  const progress = page.getByRole("list", { name: "Preparation progress" });
  const tailoring = page.getByRole("region", { name: "Tailoring", exact: true });
  await expect(progress.locator('[data-progress-state="waiting"]')).toHaveCount(3);
  await tailoring.getByRole("button", { name: "Approve tailoring" }).click();
  await expect(progress.locator('[data-progress-state="queued"]')).toContainText("Tailoring");
  stepState = "running";
  await expect(progress.locator('[data-progress-state="running"]')).toContainText("Tailoring");
  await expect(tailoring.getByText("Developed the campus planner.", { exact: true })).toHaveCount(0);

  stepState = "completed";
  await expect(progress.locator('[data-progress-state="completed"]')).toContainText("Tailoring");
  await expect(tailoring.getByText("Developed the campus planner.", { exact: true })).toBeVisible();
  const save = tailoring.getByRole("button", { name: "Save accepted edits as a new version" });
  await expect(save).toBeDisabled();
  await tailoring.getByRole("checkbox", { name: /Accept bullet 1/ }).check();
  await expect(save).toBeEnabled();
  expect(applied).toBe(0);
  await save.click();
  await expect(tailoring.getByRole("link", { name: "Open the saved version" })).toBeVisible();
  expect(applied).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("failed resume analysis shows safe status and can retry the existing workflow", async ({ page, baseURL }) => {
  const name = "Review and retry.pdf";
  const { id } = await uploadAdvisoryResume(page, baseURL, ["Skills", "JavaScript"], name);
  const path = `**/api/v1/resumes/${id}/analysis/jobs`;
  let retried = false;
  const state = () => ({ id, state: retried ? "queued" : "failed", failure: "provider_timeout", message: "Synthetic internal diagnostic" });
  await page.route(`${path}/latest`, (route) => route.fulfill({ json: { job: state() } }));
  await page.route(`**/api/v1/analysis-jobs/${id}`, (route) => route.fulfill({ json: state() }));
  await page.route(path, (route) => {
    retried = true;
    return route.fulfill({ status: 202, json: state() });
  });
  await page.goto("/resumes");
  await page.getByRole("button", { name: `Preview ${name}` }).click();
  await expect(page.getByText(/The analysis took too long/)).toBeVisible();
  await expect(page.getByText("Synthetic internal diagnostic")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry analysis", exact: true }).click();
  await expect(page.getByText("Analysis queued.", { exact: true })).toBeVisible();
});
