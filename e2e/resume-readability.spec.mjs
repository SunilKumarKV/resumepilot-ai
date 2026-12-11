import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test("detects a Projects heading after the candidate uploads a revised PDF", async ({ page, baseURL }) => {
  const email = `readability-smoke-${randomUUID()}@example.test`;
  const password = "Synthetic-Readability-2026";
  const registered = await page.request.post("/api/auth/register", {
    headers: { Origin: new URL(baseURL).origin },
    data: { email, password, displayName: "Synthetic Candidate" },
  });
  expect(registered.status()).toBe(201);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.goto("/resumes");

  async function uploadAndPreview(version) {
    const file = `readability-${version}.pdf`;
    await page.getByLabel("Resume PDF").setInputFiles(
      fileURLToPath(new URL(`../apps/api/test/fixtures/${file}`, import.meta.url)),
    );
    await page.getByRole("button", { name: "Upload PDF" }).click();
    await page.getByRole("button", { name: `Preview ${file}` }).click();
    await expect(page.getByRole("heading", { name: `Preview of ${file}` })).toBeVisible();
  }

  const panel = page.getByRole("region", { name: "Readability Checks" });
  const projects = panel.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Projects heading" }) });
  await uploadAndPreview("before");
  await expect(projects.getByText("Heading not detected", { exact: true })).toBeVisible();
  await expect(projects.getByText(/Use a standalone Projects heading/)).toBeVisible();
  await panel.getByRole("link", { name: "Upload a revised PDF" }).click();
  await expect(page).toHaveURL(/#resume-file$/);
  await uploadAndPreview("after");
  await expect(projects.getByText("Detected", { exact: true })).toBeVisible();
});
