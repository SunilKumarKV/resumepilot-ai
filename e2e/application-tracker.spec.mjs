import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";

const apiRequire = createRequire(new URL("../apps/api/package.json", import.meta.url));

test("tracks a sample job, updates the resume and stage, and downloads the saved PDF", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const email = `tracker-smoke-${randomUUID()}@example.test`;
  const password = "Synthetic-Tracker-2026";
  const headers = { Origin: new URL(baseURL).origin };
  const registered = await page.request.post("/api/auth/register", {
    headers, data: { email, password, displayName: "Synthetic Candidate" },
  });
  expect(registered.status()).toBe(201);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);

  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const uploaded = await page.request.post("/api/resumes", {
    headers, multipart: { file: { name: "Synthetic Tracker.pdf", mimeType: "application/pdf", buffer } },
  });
  expect(uploaded.status()).toBe(201);
  const { id } = await uploaded.json();
  const endpoint = `/api/resumes/${id}/analysis`;
  const profile = await page.request.get(endpoint).then((reply) => reply.json());
  await expect(await page.request.patch(endpoint, {
    headers, data: { editVersion: profile.editVersion, edits: { ...profile.edits, skills: {
      hidden: [], entries: ["JS", "React"].map((name) => ({ id: randomUUID(), name, details: "Synthetic coursework" })),
    } } },
  })).toBeOK();

  await page.goto("/jobs");
  await page.getByRole("button", { name: "Browse sample roles" }).click();
  await page.getByRole("button", { name: "Junior Developer", exact: true }).click();
  await page.getByRole("button", { name: "Track application" }).click();
  await page.getByRole("link", { name: "Open Applications" }).click();
  await expect(page).toHaveURL(/\/applications#application-[a-f0-9-]+$/);
  const application = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Junior Developer", exact: true }) });
  await expect(application.getByText(/Practice job/)).toBeVisible();
  await page.getByRole("combobox", { name: "Resume version", exact: true }).selectOption(id);
  await expect(page.getByRole("status").filter({ hasText: "Application updated." })).toBeVisible();
  await page.getByRole("combobox", { name: "Stage", exact: true }).selectOption("interview");
  await expect(page.getByText("Application updated.", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Stage", exact: true })).toHaveValue("interview");
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Resume version", exact: true })).toHaveValue(id);
  await expect(page.getByRole("combobox", { name: "Stage", exact: true })).toHaveValue("interview");
  await expect(page.getByRole("button", { name: "Account menu" })).toHaveText("SC");
  const move = page.getByRole("button", { name: "Move Junior Developer" });
  await move.press("Space");
  await expect(page.getByText("Over Interview.", { exact: true })).toBeAttached();
  await expect(page.locator("[data-application-overlay]")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("Over Applied.", { exact: true })).toBeAttached();
  await page.keyboard.press("Space");
  await expect(page.getByRole("region", { name: "Applied", exact: true }).getByRole("heading", { name: "Junior Developer" })).toBeVisible();
  await expect(page.getByText("Application updated.", { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Filter by stage", exact: true }).selectOption("closed");
  await expect(page.getByText("No applications at this stage.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Stage", exact: true })).toHaveValue("applied");

  await page.goto("/compare");
  await page.getByLabel("Resume", { exact: true }).selectOption(id);
  await page.getByLabel("Job", { exact: true }).selectOption({ label: "Junior Developer" });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByRole("button", { name: "Save Analysis", exact: true }).click();
  await page.getByRole("link", { name: "Open saved report" }).click();
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF", exact: true }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^resumepilot-analysis-[a-f0-9-]+\.pdf$/);
  const bytes = await readFile(await download.path());
  const { getDocument } = await import(apiRequire.resolve("pdfjs-dist/legacy/build/pdf.mjs"));
  async function pdfText(data) {
    const loading = getDocument({ data: new Uint8Array(data), verbosity: 0 });
    try {
      const pdf = await loading.promise;
      const parts = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        const { items } = await (await pdf.getPage(number)).getTextContent();
        parts.push(items.map(({ str }) => str).join(" "));
      }
      return parts.join(" ");
    } finally {
      await loading.destroy();
    }
  }

  const text = await pdfText(bytes);
  expect(text).toContain("Junior Developer");
  expect(text).toContain("Match score: 50%");
  expect(text).toContain("Candidate-entered evidence: JS");

  await page.emulateMedia({ colorScheme: "dark" });
  const printed = await pdfText(await page.pdf({ format: "A4", printBackground: true }));
  expect(printed).toContain("ResumePilot AI · Saved analysis");
  expect(printed).toContain("Junior Developer");
  expect(printed).toContain("50%");
  expect(printed).toContain("Saved job requirements");
  expect(printed).toContain("Synthetic coursework");
  expect(printed).not.toContain("Back to dashboard");
  expect(printed).not.toContain("Print or save as PDF");
});
