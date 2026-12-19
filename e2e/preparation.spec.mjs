import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test.skip(Boolean(process.env.E2E_BASE_URL), "Requires the local fake AI worker.");

test("opens a match plan, approves tailoring, publishes one edit and practices with the revised version", async ({ page, baseURL }) => {
  const headers = { Origin: new URL(baseURL).origin };
  const credentials = { email: `preparation-${randomUUID()}@example.test`, password: "Synthetic-Preparation-38" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...credentials, displayName: "Synthetic candidate" } })).status()).toBe(201);
  await expect(await page.request.post("/api/auth/login", { headers, data: credentials })).toBeOK();
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const uploaded = await page.request.post("/api/resumes", { headers, multipart: {
    file: { name: "Synthetic preparation.pdf", mimeType: "application/pdf", buffer },
  } });
  expect(uploaded.status()).toBe(201);
  const { id: resumeId } = await uploaded.json();
  const analysis = `/api/resumes/${resumeId}/analysis`;
  const profile = await page.request.get(analysis).then((response) => response.json());
  await expect(await page.request.patch(analysis, { headers, data: {
    editVersion: profile.editVersion,
    edits: { ...profile.edits,
      skills: { hidden: [], entries: [{ id: randomUUID(), name: "React", details: null }] },
      projects: { hidden: [], entries: [{ id: randomUUID(), name: "Campus timetable", details: "Built a React schedule view" }] },
    },
  } })).toBeOK();
  const jobs = await page.request.get("/api/job-catalog").then((response) => response.json());
  const job = jobs.find(({ title }) => title === "Junior Developer");
  await page.goto(`/compare?resumeId=${resumeId}&jobId=${job.id}&jobSource=sample`);
  await page.getByRole("link", { name: "Prepare an application" }).click();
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
  await expect(tailoring.getByRole("link", { name: "Open the saved version" })).toBeVisible();

  const interview = page.getByRole("region", { name: "Interview practice" });
  await interview.getByRole("button", { name: "Approve interview practice" }).click();
  await expect(interview.getByText("Completed", { exact: true })).toBeVisible();
  await expect(interview.getByText(/Source · Campus timetable/).first()).toBeVisible();
  await interview.getByText("Reveal suggested points", { exact: true }).first().click();
  await expect(interview.getByRole("listitem").first()).toBeVisible();
  await page.reload();
  await expect(interview.getByText("Completed", { exact: true })).toBeVisible();
});
