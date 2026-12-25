import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test.skip(Boolean(process.env.E2E_BASE_URL), "Provisions a synthetic placement coordinator in the local test database.");

test("publishes, invites, compares, shares a scoped summary, then revokes coordinator access", async ({ browser, baseURL }) => {
  const run = randomUUID();
  const coordinator = await browser.newPage();
  const student = await browser.newPage();
  const password = "Synthetic-Placement-2026";
  const headers = { Origin: new URL(baseURL).origin };
  const coordinatorEmail = `coordinator-${run}@example.test`;
  const studentEmail = `student-${run}@example.test`;
  const cell = `Synthetic Campus ${run.slice(0, 8)}`;
  async function signIn(page, email) {
    const registered = await page.request.post(new URL("/api/auth/register", baseURL).href, {
      headers, data: { email, password, displayName: "Synthetic Pilot" },
    });
    expect(registered.status()).toBe(201);
    await page.goto(new URL("/login", baseURL).href);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/profile$/);
  }

  try {
    await signIn(coordinator, coordinatorEmail);
    const root = fileURLToPath(new URL("../", import.meta.url));
    execFileSync("pnpm", ["--filter", "@resumepilot/api", "placement:provision", `pilot-${run}`, cell, coordinatorEmail], {
      cwd: root, timeout: 20_000, stdio: "pipe",
    });
    await coordinator.getByRole("link", { name: "Placement Cell", exact: true }).click();
    await coordinator.getByRole("link", { name: `Manage ${cell}` }).click();
    await coordinator.getByRole("button", { name: "Create campus listing" }).click();
    await coordinator.getByLabel("Job title").fill("Campus Junior Developer");
    await coordinator.getByLabel("Original job description").fill("Practice listing for an MCA pilot.");
    await coordinator.getByLabel("Required skills").fill("JavaScript\nGit");
    await coordinator.getByLabel("Work mode", { exact: true }).fill("Remote");
    await coordinator.getByLabel("Application URL").fill("https://careers.example.test/campus-dev");
    await coordinator.getByRole("button", { name: "Save job description" }).click();
    await coordinator.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(coordinator.getByRole("status").filter({ hasText: "Campus listing published." })).toBeVisible();

    await coordinator.getByLabel("Student email").fill(studentEmail);
    await coordinator.getByRole("button", { name: "Create invitation" }).click();
    const link = coordinator.getByRole("textbox", { name: "Invitation link" });
    await expect(link).toHaveValue(/\/placement\/join#token=/);
    await signIn(student, studentEmail);
    await student.goto(await link.inputValue());
    await student.getByRole("button", { name: "Join placement cell", exact: true }).click();
    await expect(student.getByText(`${cell} · Student member`)).toBeVisible();

    const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
    const apiUrl = (path) => new URL(path, baseURL).href;
    const uploaded = await student.request.post(apiUrl("/api/resumes"), {
      headers, multipart: { file: { name: "Private Pilot Resume.pdf", mimeType: "application/pdf", buffer } },
    });
    expect(uploaded.status()).toBe(201);
    const { id: resumeId } = await uploaded.json();
    const endpoint = apiUrl(`/api/resumes/${resumeId}/analysis`);
    const profile = await student.request.get(endpoint).then((reply) => reply.json());
    await expect(await student.request.patch(endpoint, { headers, data: {
      editVersion: profile.editVersion, edits: { ...profile.edits, skills: {
        hidden: [], entries: [{ id: randomUUID(), name: "JS", details: "Private supporting detail" }],
      } },
    } })).toBeOK();
    await expect(student.getByRole("link", { name: "Apply on source" })).toHaveAttribute("href", "https://careers.example.test/campus-dev");
    await student.goto(apiUrl("/profile"));
    await student.getByLabel("Target job roles").fill("Developer");
    await student.getByLabel("Preferred work modes").fill("Remote");
    await student.getByRole("button", { name: "Save profile" }).click();
    await expect(student.getByText("Profile saved.")).toBeVisible();
    await student.goto(apiUrl("/recommendations/live"));
    await student.getByLabel("Reviewed resume").selectOption(resumeId);
    await expect(student.getByLabel("Work mode", { exact: true })).toHaveValue("Remote");
    await student.getByRole("button", { name: "Find matches" }).click();
    await expect(student.getByRole("heading", { name: "Campus Junior Developer · 50% match" })).toBeVisible();
    await student.getByLabel("Work mode", { exact: true }).fill("On-site");
    await student.getByRole("button", { name: "Find matches" }).click();
    await expect(student.getByText("No live jobs match these filters. Try broadening your search.")).toBeVisible();
    await student.getByLabel("Work mode", { exact: true }).fill("");
    await student.getByRole("button", { name: "Find matches" }).click();
    await student.getByRole("link", { name: "Compare Campus Junior Developer", exact: true }).click();
    await expect(student.getByRole("combobox", { name: "Job", exact: true })).toHaveValue(/^campus:/);
    await expect(student.getByRole("region", { name: "Resume-to-job match" }).getByText("50%", { exact: true })).toBeVisible();
    await expect(student.getByRole("link", { name: "Apply on source" })).toHaveAttribute("href", "https://careers.example.test/campus-dev");
    await student.getByRole("button", { name: "Save Analysis" }).click();
    await student.getByRole("link", { name: "Open saved report" }).click();
    await student.getByRole("button", { name: "Share with Placement Cell", exact: true }).click();
    await student.getByRole("button", { name: `Share with ${cell}`, exact: true }).click();
    await expect(student.getByRole("status").filter({ hasText: `Shared with ${cell}.` })).toBeVisible();

    await coordinator.reload();
    await coordinator.getByRole("link", { name: "Open shared report for Campus Junior Developer" }).click();
    await expect(coordinator.getByRole("heading", { name: "Shared report", exact: true })).toBeVisible();
    await expect(coordinator.getByText("Resume-to-job match · 50%", { exact: true })).toBeVisible();
    await expect(coordinator.getByText("Private supporting detail")).toHaveCount(0);
    await expect(coordinator.getByText("Private Pilot Resume.pdf")).toHaveCount(0);
    await expect(coordinator).toHaveTitle("Shared report | ResumePilot AI");
    await expect(coordinator.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
    await coordinator.emulateMedia({ media: "print" });
    await expect(coordinator.getByText("ResumePilot AI · Shared placement report")).toBeVisible();
    await expect(coordinator.getByText("Resume-to-job match · 50%", { exact: true })).toBeVisible();
    await expect(coordinator.getByRole("link", { name: "Back to placement cell" })).toBeHidden();
    await expect(coordinator.getByText("Private supporting detail")).toHaveCount(0);
    await coordinator.emulateMedia({ media: "screen" });
    await coordinator.setViewportSize({ width: 390, height: 844 });
    expect(await coordinator.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await coordinator.getByRole("link", { name: "Back to placement cell" }).focus();
    await expect(coordinator.getByRole("link", { name: "Back to placement cell" })).toBeFocused();
    if (process.env.E2E_SCREENSHOTS_DIR) {
      await coordinator.screenshot({ path: join(process.env.E2E_SCREENSHOTS_DIR, "coordinator-mobile.png"), fullPage: true, animations: "disabled" });
    }

    await student.getByRole("button", { name: `Revoke access for ${cell}` }).click();
    await expect(student.getByText(`Access revoked for ${cell}.`)).toBeVisible();
    const denied = await coordinator.reload();
    expect(denied.status()).toBe(404);
    const reportUrl = student.url();
    const cellId = new URL(coordinator.url()).pathname.split("/")[2];
    const syntheticJobs = [
      { title: "Campus SQL Intern", requiredSkills: ["SQL"] },
      { title: "Campus Unspecified Role", requiredSkills: [] },
    ];
    for (const job of syntheticJobs) {
      const created = await coordinator.request.post(apiUrl(`/api/placement/cells/${cellId}/jobs`), {
        headers, data: { ...job, description: "Synthetic job for the shortlist." },
      });
      expect(created.status()).toBe(201);
      job.id = (await created.json()).id;
      await expect(await coordinator.request.patch(apiUrl(`/api/placement/cells/${cellId}/jobs/${job.id}/status`), {
        headers, data: { status: "published" },
      })).toBeOK();
    }
    const otherUpload = await student.request.post(apiUrl("/api/resumes"), {
      headers, multipart: { file: { name: "Synthetic stronger resume.pdf", mimeType: "application/pdf", buffer } },
    });
    expect(otherUpload.status()).toBe(201);
    const { id: otherId } = await otherUpload.json();
    await expect(await student.request.patch(apiUrl(`/api/resumes/${otherId}/analysis`), { headers, data: {
      editVersion: profile.editVersion, edits: { ...profile.edits,
        skills: { hidden: [], entries: ["JavaScript", "Git"].map((name) => ({ id: randomUUID(), name, details: null })) },
        projects: { hidden: [], entries: [{ id: randomUUID(), name: "Campus timetable", details: "Built the course filter" }] },
      },
    } })).toBeOK();
    await student.goto(apiUrl("/placement"));
    await student.getByRole("listitem").filter({ hasText: "Campus Junior Developer" })
      .getByRole("link", { name: "Compare alongside other jobs" }).click();
    await student.getByLabel("Reviewed resume").selectOption(resumeId);
    await student.getByLabel("Live job 1").selectOption({ label: `Campus Junior Developer · ${cell}` });
    await student.getByLabel("Live job 2").selectOption(syntheticJobs[0].id);
    await student.getByLabel("Live job 3 (optional)").selectOption(syntheticJobs[1].id);
    await student.getByRole("button", { name: "Compare jobs", exact: true }).click();
    await expect(student.getByText("Job Match Score: 50%")).toBeVisible();
    await expect(student.getByText("Insufficient requirements")).toBeVisible();
    await student.getByRole("button", { name: "Choose Campus Junior Developer", exact: true }).click();
    await student.getByLabel(/Synthetic stronger resume/).check();
    await student.getByRole("button", { name: "Rank versions" }).click();
    const strongest = student.getByRole("article").filter({ hasText: "Synthetic stronger resume.pdf" });
    await expect(strongest.getByText("Job Match Score: 100%")).toBeVisible();
    await strongest.getByRole("button", { name: "Tailor this version" }).click();
    await student.getByLabel(/I agree to send/).check();
    await student.getByRole("button", { name: "Generate draft" }).click();
    const bullet = student.getByRole("group", { name: /Draft bullet/ });
    await expect(bullet.getByText("Pending", { exact: true })).toBeVisible();
    await bullet.getByRole("button", { name: "Reject", exact: true }).click();
    await expect(bullet.getByText("Rejected", { exact: true })).toBeVisible();
    await student.getByRole("button", { name: "Accept all suggestions" }).click();
    await expect(bullet.getByText("Accepted", { exact: true })).toBeVisible();
    await student.getByRole("button", { name: "Reset decisions" }).click();
    await expect(bullet.getByText("Pending", { exact: true })).toBeVisible();
    await bullet.getByLabel("Draft wording").fill("Built a course filter for the campus timetable.");
    await bullet.getByRole("button", { name: "Accept", exact: true }).click();
    await student.getByText("Preview accepted wording", { exact: true }).click();
    await expect(student.getByText("Built a course filter for the campus timetable.", { exact: true }).last()).toBeVisible();
    await student.getByRole("button", { name: "Save draft profile revision" }).click();
    await expect(student.getByText("Saved candidate-approved draft.")).toBeVisible();
    await student.getByRole("button", { name: "Rerun Job Match" }).click();
    await expect(student.getByText("Score change: 0 percentage points")).toBeVisible();
    await expect(student.getByText("No scored requirements changed.")).toBeVisible();
    await student.getByRole("link", { name: "Open draft profile" }).click();
    await expect(student).toHaveURL(/\/resumes\?resumeId=/);
    await expect(student.getByText("Built a course filter for the campus timetable.", { exact: true })).toBeVisible();
    await student.goto(reportUrl);
    await expect(student.getByText("50%", { exact: true })).toBeVisible();

    await coordinator.goto(new URL("/placement", baseURL).href);
    await coordinator.getByRole("link", { name: `Manage ${cell}` }).click();
    await coordinator.getByRole("listitem").filter({ hasText: "Campus Junior Developer" }).getByRole("button", { name: "Close", exact: true }).click();
    await expect(coordinator.getByText("Campus listing closed.")).toBeVisible();
    await student.goto(new URL("/placement", baseURL).href);
    await expect(student.getByRole("link", { name: "Apply on source" })).toHaveCount(0);

    await expect(coordinator.getByRole("heading", { name: "Shared report", exact: true })).toHaveCount(0);
  } finally {
    await Promise.all([coordinator.close(), student.close()]);
  }
});
