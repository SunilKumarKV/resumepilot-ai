import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("settings jump links and notification grouping work at 360px with reduced motion", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const account = { email: `settings-polish-${randomUUID()}@example.test`, password: "Synthetic-Settings-2026" };
  await expect(await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Settings Candidate" } })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data: account })).toBeOK();
  await page.route("**/api/billing", (route) => route.fulfill({ json: {
    plan: "Free", limit: 10, remaining: 4, resetsAt: "2030-01-01T00:00:00Z",
    subscriptions: [], payments: [],
    offers: [{ provider: "fake", interval: "month", amount: 100, currency: "USD", totalCount: null }],
  } }));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/settings");
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Billing" }).press("Enter");
  await expect(page).toHaveURL(/#settings-billing$/);
  const billing = page.getByRole("region", { name: "Plan and billing" });
  await expect(billing.getByRole("meter")).toHaveAttribute("aria-valuenow", "4");
  await expect(billing.getByRole("status")).toContainText("4 of 10 AI requests remaining");
  await expect(billing.getByRole("button", { name: "Sandbox monthly checkout" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  const newPassword = `${account.password}-new`;
  expect((await page.request.patch("/api/account/password", { headers, data: { currentPassword: account.password, password: newPassword } })).status()).toBe(204);
  await expect(await page.request.post("/api/auth/login", { headers, data: { email: account.email, password: newPassword } })).toBeOK();
  await page.goto("/notifications");
  const unread = page.locator("#unread-notifications");
  const read = page.locator("#read-notifications");
  await expect(unread.getByRole("link", { name: "Your password was changed" })).toBeVisible();
  await unread.getByRole("button", { name: "Mark read", exact: true }).click();
  await expect(read.getByRole("link", { name: "Your password was changed" })).toBeVisible();
  await expect(read.getByRole("listitem")).toHaveCSS("animation-name", "none");
  await expect(unread.getByRole("link", { name: "Your password was changed" })).toHaveCount(0);
});
