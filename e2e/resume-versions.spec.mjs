import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("compares two synthetic uploads and retains the earlier saved report", async ({ page, baseURL }) => {
  const email = `versions-smoke-${randomUUID()}@example.test`;
  const password = "Synthetic-Versions-2026";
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

  async function upload(version, skills) {
    const buffer = await readFile(new URL(`../docs/mca-demo/fixtures/resume-${version}.pdf`, import.meta.url));
    const name = `Synthetic ${version}.pdf`;
    const response = await page.request.post("/api/resumes", {
      headers, multipart: { file: { name, mimeType: "application/pdf", buffer } },
    });
    expect(response.status()).toBe(201);
    const { id } = await response.json();
    const endpoint = `/api/resumes/${id}/analysis`;
    const profile = await page.request.get(endpoint).then((reply) => reply.json());
    await expect(await page.request.patch(endpoint, {
      headers, data: { editVersion: profile.editVersion, edits: { ...profile.edits, skills: {
        hidden: [], entries: skills.map((skill) => ({ id: randomUUID(), name: skill, details: "Synthetic coursework" })),
      } } },
    })).toBeOK();
    return id;
  }

  const before = await upload("before", ["JS", "React"]);
  const after = await upload("after", ["JavaScript", "React", "Git"]);
  await page.goto("/compare");
  await page.getByLabel("Resume", { exact: true }).selectOption(before);
  await page.getByLabel("Job", { exact: true }).selectOption({ label: "Junior Developer" });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByRole("region", { name: "Resume-to-job match" }).getByText("50%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save Analysis", exact: true }).click();
  const link = page.getByRole("link", { name: "Open saved report" });
  await expect(link).toBeVisible();
  const report = await link.getAttribute("href");
  await page.getByRole("link", { name: "Compare Versions", exact: true }).click();
  await page.getByLabel("Before resume").selectOption(before);
  await page.getByLabel("After resume").selectOption(after);
  await page.getByLabel("Job", { exact: true }).selectOption({ label: "Junior Developer" });
  await page.getByRole("button", { name: "Compare versions", exact: true }).click();
  const result = page.getByRole("region", { name: "Version comparison" });
  await expect(result.getByText("Improvement · +39 percentage points", { exact: true })).toBeVisible();
  await expect(result.getByRole("region", { name: "Before", exact: true }).getByText("50%", { exact: true })).toBeVisible();
  await expect(result.getByRole("region", { name: "After", exact: true }).getByText("89%", { exact: true })).toBeVisible();
  await expect(result.getByRole("region", { name: "Newly evidenced requirements" }).getByText("Git · Required skill")).toBeVisible();
  await expect(result.getByRole("region", { name: "Evidence changes with the same coverage" }).getByText("JavaScript · Required skill")).toBeVisible();
  if (process.env.E2E_SCREENSHOTS_DIR) {
    await page.screenshot({ path: join(process.env.E2E_SCREENSHOTS_DIR, "version-comparison.png"), fullPage: true });
  }
  const endpoint = `/api/resumes/${before}/analysis`;
  const profile = await page.request.get(endpoint).then((reply) => reply.json());
  await expect(await page.request.patch(endpoint, {
    headers, data: { editVersion: profile.editVersion, edits: { ...profile.edits,
      skills: { hidden: [], entries: [...profile.edits.skills.entries, { id: randomUUID(), name: "Git", details: null }] },
    } },
  })).toBeOK();
  await page.goto(report);
  await expect(page.getByRole("region", { name: "Resume-to-job match" }).getByText("50%", { exact: true })).toBeVisible();
  const response = await page.request.get(`/api/saved-analyses/${report.split("/").at(-1)}/pdf`);
  await expect(response).toBeOK();
  const require = createRequire(new URL("../apps/api/package.json", import.meta.url));
  const { getDocument } = await import(require.resolve("pdfjs-dist/legacy/build/pdf.mjs"));
  const pdf = getDocument({ data: new Uint8Array(await response.body()), verbosity: 0 });
  try {
    const document = await pdf.promise;
    const content = await (await document.getPage(1)).getTextContent();
    expect(content.items.map(({ str }) => str).join(" ")).toContain("Match score: 50%");
  } finally {
    await pdf.destroy();
  }

});
