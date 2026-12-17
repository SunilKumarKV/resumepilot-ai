import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const password = "Synthetic-Feature-Password-2026";

async function account(page, baseURL) {
  const headers = { Origin: baseURL };
  const email = `features-${randomUUID()}@example.test`;
  expect((await page.request.post("/api/auth/register", { headers, data: { email, password, displayName: "Feature Candidate" } })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { headers, data: { email, password } })).status()).toBe(200);
  return { email, headers };
}

async function resume(page, headers) {
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const upload = await page.request.post("/api/resumes", { headers, multipart: { file: { buffer, name: "Draft.pdf", mimeType: "application/pdf" } } });
  expect(upload.status()).toBe(201);
  return (await upload.json()).id;
}

test("archives and restores a resume in the library", async ({ page, baseURL }) => {
  const { headers } = await account(page, baseURL);
  await resume(page, headers);
  await page.goto("/resumes");

  const resumeHeading = page.getByRole("heading", { name: "Draft.pdf", exact: true });
  const archiveFilter = page.getByRole("checkbox", { name: "Show archived resumes" });
  await page.getByLabel("Actions for Draft.pdf").click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(resumeHeading).toHaveCount(0);

  await page.reload();
  await archiveFilter.check();
  await expect(resumeHeading).toBeVisible();
  await page.getByLabel("Actions for Draft.pdf").click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(resumeHeading).toHaveCount(0);

  await page.reload();
  await expect(resumeHeading).toBeVisible();
});

test("edits a draft, publishes a new version and exports a PDF", async ({ page, baseURL }) => {
  const { headers } = await account(page, baseURL);
  const id = await resume(page, headers);
  await page.goto(`/resume-editor?resumeId=${id}`);
  await page.getByLabel("Resume title").fill("Edited resume");
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save as resume version" }).click();
  await expect(page.getByRole("link", { name: "Edited resume.pdf" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download resume PDF" }).click();
  expect((await download).suggestedFilename()).toBe("resumepilot-resume.pdf");
  await page.reload();
  await expect(page.getByLabel("Resume title")).toHaveValue("Edited resume");
});

test("generates, edits and exports a saved cover letter", async ({ page, baseURL }) => {
  const { headers } = await account(page, baseURL);
  const id = await resume(page, headers);
  await page.goto(`/resume-editor?resumeId=${id}`);
  await page.getByText("Projects (0)", { exact: true }).click();
  await page.getByRole("button", { name: "Add entry" }).filter({ visible: true }).click();
  await page.getByLabel("Name", { exact: true }).filter({ visible: true }).fill("Campus timetable app");
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save as resume version" }).click();
  await expect(page.getByRole("link", { name: "Draft.pdf", exact: true })).toHaveCount(2);
  const version = await page.getByRole("link", { name: "Draft.pdf", exact: true }).first().getAttribute("href");
  await page.goto("/cover-letters");
  await page.getByLabel("Resume", { exact: true }).selectOption(new URL(version, baseURL).searchParams.get("resumeId"));
  await page.getByLabel("Job", { exact: true }).selectOption("paste");
  await page.getByLabel("Job title").fill("Junior Developer");
  await page.getByLabel("Job description").fill("Build timetable features");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Generate cover letter" }).click();
  await expect(page.getByLabel("Letter text")).toHaveValue(/Campus timetable app/);
  await page.getByLabel("Letter text").fill("Candidate-approved letter");
  await page.getByRole("button", { name: "Save edits" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PDF" }).click();
  expect((await download).suggestedFilename()).toBe("resumepilot-cover-letter.pdf");
});

test("opens the inbox and marks a private account notice read", async ({ page, baseURL }) => {
  const { email, headers } = await account(page, baseURL);
  await page.goto("/notifications");
  await expect(page.getByText("There are no notifications yet.")).toBeVisible();
  const response = await page.request.get("/api/notifications");
  expect(await response.json()).toMatchObject({ unread: 0, emailEnabled: false });
  const newPassword = `${password}-new`;
  const change = await page.request.patch("/api/account/password", { headers, data: { currentPassword: password, password: newPassword } });
  expect(change.status()).toBe(204);
  expect((await page.request.post("/api/auth/login", { headers, data: { email, password: newPassword } })).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole("link", { name: "Your password was changed" })).toBeVisible();
  await page.getByRole("button", { name: "Mark read", exact: true }).click();
  await expect(page.getByText("0 unread", { exact: true })).toBeVisible();
});

test("monitoring is silent by default", async ({ page, baseURL }) => {
  test.skip(Boolean(process.env.ERROR_MONITOR_URL || process.env.E2E_BASE_URL), "Requires default local monitoring configuration.");
  await page.goto("/");
  expect((await page.request.post("/api/error-monitor", { headers: { Origin: baseURL } })).status()).toBe(204);
});

test("uploads DOCX, previews extracted text and reopens the saved analysis", async ({ page, baseURL }) => {
  await account(page, baseURL);
  await page.goto("/resumes");
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.docx", import.meta.url));
  await page.getByLabel("Resume file").setInputFiles({
    name: "Synthetic DOCX.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer,
  });
  await page.getByRole("button", { name: "Upload resume", exact: true }).click();
  const open = page.getByRole("button", { name: "Preview Synthetic DOCX.docx", exact: true });
  await open.click();
  await expect(page.locator("pre").filter({ hasText: "Implemented schedule filters" })).toContainText("SQLite");
  await expect(page.getByRole("region", { name: "Detected contact details" })).toContainText("candidate.o'neil@example.test");
  await page.getByRole("button", { name: "Analyze Resume", exact: true }).click();
  await expect(page.getByText("Analysis ready for review.", { exact: true })).toBeVisible();
  const projects = page.getByRole("region", { name: "Projects", exact: true });
  await expect(projects.getByText("Campus timetable app", { exact: true })).toBeVisible();
  await page.reload();
  await open.click();
  await expect(projects.getByText("Campus timetable app", { exact: true })).toBeVisible();
});

test("extracts and reviews a job document, then compares the corrected private job", async ({ page, baseURL }) => {
  const { headers } = await account(page, baseURL);
  const resumeId = await resume(page, headers);
  expect((await page.request.post(`/api/resumes/${resumeId}/analysis`, { headers, data: { consent: true, provider: "fake" } })).ok()).toBe(true);
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Paste a job description" }).click();
  await page.getByRole("radio", { name: "Upload Document" }).check();
  const buffer = await readFile(new URL("../apps/api/test/fixtures/job-description.docx", import.meta.url));
  await page.getByLabel("Job description document").setInputFiles({ name: "job.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer });
  await page.getByRole("button", { name: "Extract document text" }).click();
  await expect(page.getByLabel("Original job description")).toHaveValue(/Required skills: Git, TypeScript/u);
  await page.getByLabel(/Analyze with the local demo provider/).check();
  await page.getByRole("button", { name: "Analyze Job Description" }).click();
  await expect(page.getByLabel("Required skills", { exact: true })).toHaveValue("Git\nTypeScript");
  await expect(page.getByLabel("Minimum experience (years)")).toHaveValue("0");
  await page.getByLabel("Required skills", { exact: true }).fill("Git\nJavaScript");
  await page.getByRole("button", { name: "Save job description" }).click();
  await expect(page.getByRole("main").getByText("Job description saved.", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Junior Platform Engineer", exact: true }).click();
  await expect(page.getByLabel("Required skills", { exact: true })).toHaveValue("Git\nJavaScript");
  await page.getByRole("link", { name: "Compare this job" }).click();
  await page.getByLabel("Resume", { exact: true }).selectOption(resumeId);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByRole("region", { name: "Resume-to-job match", exact: true })).toContainText("JavaScript");
});

test("saves a manual pasted job when the UI reports AI disabled", async ({ page, baseURL }) => {
  await account(page, baseURL);
  await page.route("**/api/jobs/intake", (route) => route.fulfill({ json: { provider: "disabled" } }));
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Paste a job description" }).click();
  await expect(page.getByText(/AI analysis is unavailable/u)).toBeVisible();
  await page.getByLabel("Original job description").fill("Synthetic role for manual review.");
  await page.getByLabel("Job title", { exact: true }).fill("Manual synthetic job");
  await page.getByRole("button", { name: "Save job description" }).click();
  await expect(page.getByRole("main").getByText("Job description saved.", { exact: true })).toBeVisible();
});

test("reviews Resume Quality and opens score-neutral job evidence alongside an older saved report", async ({ page, baseURL }) => {
  const { headers } = await account(page, baseURL);
  const resumeId = await resume(page, headers);
  const analysisURL = `/api/resumes/${resumeId}/analysis`;
  const analysis = await (await page.request.get(analysisURL)).json();
  const sections = { ...analysis.edits,
    education: { hidden: [], entries: [{ id: randomUUID(), name: "B.Tech", details: "Computer Science" }] },
    skills: { hidden: [], entries: [{ id: randomUUID(), name: "JS", details: null }] },
    projects: { hidden: [], entries: [{ id: randomUUID(), name: "Campus timetable", details: "I built a web application using JS." }] },
  };
  expect((await page.request.patch(analysisURL, { headers, data: { editVersion: analysis.editVersion, edits: sections } })).status()).toBe(200);
  const fields = { title: "Synthetic quality comparison", description: "Synthetic platform role", requiredSkills: ["JavaScript", "SQL"] };
  const job = await (await page.request.post("/api/jobs", { headers, data: fields })).json();
  const compareURL = `/compare?resumeId=${resumeId}&jobSource=private&jobId=${job.id}`;
  await page.goto(compareURL);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const result = page.getByRole("region", { name: "Resume-to-job match", exact: true });
  await expect(result.getByLabel("Score calculation")).toContainText("50%");
  await page.getByRole("button", { name: "Save Analysis", exact: true }).click();
  const oldReport = page.getByRole("link", { name: "Open saved report", exact: true });
  await expect(oldReport).toBeVisible();
  const savedURL = await oldReport.getAttribute("href");

  await page.goto(`/resumes?resumeId=${resumeId}`);
  const quality = page.getByRole("region", { name: "Resume Quality", exact: true });
  await expect(quality.getByText(/Assessment coverage 100/)).toBeVisible();
  await quality.getByRole("button", { name: "Get editorial feedback" }).click();
  await expect(quality.getByText("Action verbs", { exact: true })).toBeVisible();
  await quality.getByRole("button", { name: "Review in profile editor" }).click();
  await expect(page.getByLabel("Details (optional)", { exact: true })).toHaveValue("Built a web application using JS.");
  await page.getByRole("button", { name: "Save correction", exact: true }).click();
  await expect(page.getByRole("region", { name: "Resume analysis", exact: true }).getByText("Correction saved.", { exact: true })).toBeVisible();

  expect((await page.request.put(`/api/jobs/${job.id}`, { headers, data: {
    ...fields, requirements: { education: "Bachelor degree in Computer Science", keywords: "JavaScript, JS, Git", experience: "", responsibilities: "", industry: "" },
  } })).status()).toBe(200);
  await page.goto(compareURL);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(result.getByRole("region", { name: "Education evidence" })).toContainText("B.Tech");
  await expect(result.getByRole("region", { name: "Keyword evidence" })).toContainText("Git · Unevidenced");
  await expect(result.getByLabel("Score calculation")).toContainText("50%");
  await page.goto(savedURL);
  await expect(result.getByLabel("Score calculation")).toContainText("50%");
  await expect(result.getByRole("region", { name: "Keyword evidence" })).toHaveCount(0);
});

test("imports a builder draft, reorders it and exports a restored immutable version", async ({ page, baseURL }) => {
  const { headers } = await account(page, baseURL);
  const source = await resume(page, headers);
  const profileURL = `/api/resumes/${source}/analysis`;
  const profile = await (await page.request.get(profileURL)).json();
  const extraction = { ...profile.edits,
    skills: { hidden: [], entries: [{ id: randomUUID(), name: "TypeScript", details: null }] },
    projects: { hidden: [], entries: [{ id: randomUUID(), name: "Campus timetable", details: "Built a schedule filter." }] },
  };
  expect((await page.request.patch(profileURL, { headers, data: { editVersion: profile.editVersion, edits: extraction } })).status()).toBe(200);
  await page.goto("/resume-editor");
  await page.getByRole("button", { name: "Import reviewed profile from Draft.pdf" }).click();
  await page.getByLabel("Resume title").fill("Builder first");
  await page.getByRole("button", { name: "Move Projects section up" }).press("Enter");
  await page.getByRole("button", { name: "Move Projects section up" }).press("Enter");
  await page.getByLabel("Template").selectOption("modern");
  await page.getByLabel("Accent color").selectOption("teal");
  const preview = page.getByRole("region", { name: "Live resume preview" });
  await expect(preview).toHaveText(/Projects[\s\S]*Campus timetable[\s\S]*Skills/u);
  await expect(page.getByRole("status").filter({ hasText: "Draft saved." })).toBeVisible();
  await page.getByRole("button", { name: "Save as resume version" }).click();
  const first = page.getByRole("link", { name: "Builder first.pdf", exact: true });
  await expect(first).toBeVisible();
  await page.getByLabel("Resume title").fill("Builder second");
  await page.getByLabel("Template").selectOption("classic");
  await expect(page.getByRole("status").filter({ hasText: "Draft saved." })).toBeVisible();
  await page.getByRole("button", { name: "Save as resume version" }).click();
  await expect(page.getByRole("link", { name: "Builder second.pdf", exact: true })).toBeVisible();
  await first.click();
  await expect(page.getByText(/This saved version is read-only/)).toBeVisible();
  const earlierURL = page.url();
  await page.getByRole("button", { name: "Restore as new version" }).click();
  await expect(page).not.toHaveURL(earlierURL);
  await expect(preview.getByRole("heading", { name: "Builder first" })).toBeVisible();

  await test.step("share the saved version with a signed-out recipient, then revoke it", async () => {
    const shares = page.getByRole("region", { name: "Share saved version" });
    await shares.getByLabel(/I reviewed the version/).check();
    await shares.getByRole("button", { name: "Create share link" }).click();
    const issued = shares.getByLabel("New share link");
    await expect(issued).toHaveValue(/shared-resume#/u);
    const link = await issued.inputValue();
    const recipient = await page.context().browser().newContext();
    try {
      const anonymous = await recipient.newPage();
      const response = await anonymous.goto(link);
      expect(response.headers()["referrer-policy"]).toBe("no-referrer");
      await expect(anonymous.getByRole("region", { name: "Shared resume preview" })).toContainText("Builder first");
      await expect(anonymous.getByRole("heading", { name: "Builder second" })).toHaveCount(0);
      await expect(anonymous.getByRole("button", { name: "Download PDF" })).toHaveCount(0);
      expect(anonymous.url()).not.toContain("#");
      await shares.getByRole("button", { name: "Revoke link" }).click();
      await expect(shares.getByText("Share link revoked.")).toBeVisible();
      await anonymous.goto(link);
      await expect(anonymous.getByRole("main").getByRole("alert")).toContainText("This resume link is unavailable");
    } finally {
      await recipient.close();
    }
  });

  const pdf = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download resume PDF" }).click();
  expect((await pdf).suggestedFilename()).toBe("resumepilot-resume.pdf");
  const docx = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download resume DOCX" }).click();
  const exported = await docx;
  await page.goto("/resumes");
  await page.getByLabel("Resume file").setInputFiles({
    name: "restored.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: await readFile(await exported.path()),
  });
  await page.getByRole("button", { name: "Upload resume" }).click();
  await page.getByRole("button", { name: "Preview restored.docx" }).click();
  await expect(page.locator("pre").filter({ hasText: "Builder first" })).toHaveText(/Projects[\s\S]*Campus timetable[\s\S]*Skills[\s\S]*TypeScript/u);
});
