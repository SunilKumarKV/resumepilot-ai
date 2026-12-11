import { randomUUID } from "node:crypto";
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

  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  async function upload(name, skills) {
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

  const before = await upload("Synthetic Before.pdf", ["JS", "React"]);
  const after = await upload("Synthetic After.pdf", ["JavaScript", "React", "Git"]);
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
  await page.goto(report);
  await expect(page.getByRole("region", { name: "Resume-to-job match" }).getByText("50%", { exact: true })).toBeVisible();
});
