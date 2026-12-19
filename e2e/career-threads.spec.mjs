import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("saves a career conversation across reloads and deletes the thread", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const account = { email: `threads-${randomUUID()}@example.test`, password: "Synthetic-Career-2026" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Synthetic Candidate" } })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { headers, data: account })).status()).toBe(200);
  await page.goto("/career");
  const panel = page.getByRole("region", { name: "Career conversations" });
  await panel.getByRole("button", { name: "Open career conversations" }).click();
  await panel.getByLabel("Thread title").fill("Help desk practice");
  await panel.getByLabel("Target role").fill("IT support");
  await panel.getByRole("button", { name: "Create thread" }).click();
  await panel.getByLabel("Career question").fill("How do I practice troubleshooting?");
  await panel.getByRole("button", { name: "Ask assistant" }).click();
  await expect(panel.getByRole("list", { name: "Messages" })).toContainText("Source: IT support");
  await page.reload();
  await panel.getByRole("button", { name: "Open career conversations" }).click();
  await panel.getByRole("button", { name: "Help desk practice" }).click();
  await expect(panel.getByRole("list", { name: "Messages" })).toContainText("How do I practice troubleshooting?");
  page.once("dialog", (dialog) => dialog.accept());
  await panel.getByRole("button", { name: "Delete thread" }).click();
  await expect(panel.getByText("No saved threads.", { exact: false })).toBeVisible();
});
