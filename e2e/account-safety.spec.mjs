import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const password = "Synthetic-Account-Password-2026";

async function register(page, baseURL) {
  const headers = { Origin: baseURL };
  const email = `account-${randomUUID()}@example.test`;
  const response = await page.request.post("/api/auth/register", { headers, data: { email, password, displayName: "Safety Candidate" } });
  expect(response.status()).toBe(201);
  const login = await page.request.post("/api/auth/login", { headers, data: { email, password } });
  expect(login.status()).toBe(200);
  return email;
}

async function mailLink(email, route) {
  const outbox = process.env.E2E_MAIL_OUTBOX;
  let link;
  await expect.poll(async () => {
    for (const file of await readdir(outbox)) {
      const message = await readFile(join(outbox, file), "utf8").then(JSON.parse).catch(() => null);
      if (message?.to === email && message.text.includes(`/${route}#`)) {
        link = message.text.split(/\s+/).at(-1);
        return true;
      }
    }
    return false;
  }).toBe(true);
  return link;
}

test("verifies email and resets a password using the development outbox", async ({ page, baseURL }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "Requires the local development outbox.");
  const email = await register(page, baseURL);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await page.goto(await mailLink(email, "verify-email"));
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page.getByText("Email verified.", { exact: true })).toBeVisible();

  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("If an account uses that email, a reset link will be sent.")).toBeVisible();
  await page.goto(await mailLink(email, "reset-password"));
  await page.getByLabel("New password", { exact: true }).fill(`${password}-new`);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Password updated. Sign in with your new password.")).toBeVisible();
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
  const login = await page.request.post("/api/auth/login", {
    headers: { Origin: baseURL }, data: { email, password: `${password}-new` },
  });
  expect(login.status()).toBe(200);
});

test("exports data and deletes the account after password confirmation", async ({ page, baseURL }) => {
  const email = await register(page, baseURL);
  await page.goto("/settings");
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "Export my data" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("resumepilot-data.json");
  const payload = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(payload.email).toBe(email);
  expect(payload).not.toHaveProperty("passwordHash");
  await page.getByRole("button", { name: "Delete my account", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Current password").fill(password);
  await dialog.getByRole("button", { name: "Permanently delete my account" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/account/export")).status()).toBe(401);
});
