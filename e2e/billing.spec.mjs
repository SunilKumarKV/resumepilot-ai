import { createHmac, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { DatabaseService } from "../apps/api/dist/database/database.module.js";
import { billingMonth } from "../apps/api/dist/billing/allowance.js";

test.skip(Boolean(process.env.E2E_BASE_URL), "Requires disposable local billing fixtures and the background worker.");

test("exhausts Free usage, confirms sandbox Premium through a verified event, and cancels", async ({ page, baseURL }) => {
  const env = fileURLToPath(new URL("../.env", import.meta.url));
  if (!process.env.DATABASE_URL && existsSync(env)) loadEnvFile(env);
  const db = new DatabaseService({ DATABASE_URL: process.env.DATABASE_URL });
  const headers = { Origin: new URL(baseURL).origin };
  const login = { email: `billing-e2e-${randomUUID()}@example.test`, password: "Synthetic-Billing-36" };
  let user;
  const reference = randomUUID();

  try {
    expect((await page.request.post("/api/auth/register", { headers, data: { ...login, displayName: "Synthetic Billing" } })).status()).toBe(201);
    await expect(await page.request.post("/api/auth/login", { headers, data: login })).toBeOK();
    user = await db.user.findUniqueOrThrow({ where: { email: login.email }, select: { id: true } });
    await page.goto("/settings");
    const panel = page.getByRole("region", { name: "Plan and billing" });
    await expect(panel.getByText("Free", { exact: true })).toBeVisible();
    const allowance = await page.request.get("/api/billing").then((response) => response.json());
    const { month } = billingMonth();
    await db.aiAllowance.create({ data: { userId: user.id, month, used: allowance.limit - 1 } });

    const resume = await db.resume.create({ data: { userId: user.id, fileName: "Synthetic.pdf",
      fileSize: 40, extractedText: "Skills: Python" } });
    function enqueue() {
      return page.request.post(`/api/resumes/${resume.id}/analysis/jobs`, { headers, data: {
        consent: true, provider: "fake", requestId: randomUUID(),
      } });
    }
    expect((await enqueue()).status()).toBe(202);
    const second = await db.resume.create({ data: { userId: user.id, fileName: "Second.pdf", fileSize: 45, extractedText: "Skills: SQL" } });
    const denied = await page.request.post(`/api/resumes/${second.id}/analysis/jobs`, { headers, data: {
      consent: true, provider: "fake", requestId: randomUUID(),
    } });
    expect(denied.status()).toBe(429);
    expect((await denied.json()).code).toBe("ai_allowance_exhausted");
    await panel.getByRole("button", { name: "Refresh billing status" }).click();
    await expect(panel.getByText(`0 of ${allowance.limit} AI requests remaining`, { exact: false })).toBeVisible();
    await panel.getByRole("button", { name: "Sandbox monthly checkout" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(/billing=pending/);
    await expect(panel.getByText(/Checkout pending/)).toBeVisible();

    const subscription = await db.billingSubscription.findFirstOrThrow({ where: { userId: user.id } });
    const now = Math.floor(Date.now() / 1000);
    const end = now + 7 * 86400;
    const payload = JSON.stringify({ id: reference, subscription: subscription.id, state: "active", at: now, until: end });
    const signature = createHmac("sha256", "resumepilot-local-billing-fixture").update(payload).digest("hex");
    const api = process.env.E2E_API_BASE_URL ?? "http://127.0.0.1:44009";
    const accepted = await page.request.post(`${api}/billing/webhooks/fake`, {
      headers: { "Content-Type": "application/json", "x-fake-signature": signature }, data: payload,
    });
    expect(accepted.status()).toBe(204);
    await expect.poll(async () => page.request.get("/api/billing").then((response) => response.json()).then(({ plan }) => plan)).toBe("Premium");
    await panel.getByRole("button", { name: "Refresh billing status" }).click();
    await expect(panel.getByText("Premium", { exact: true })).toBeVisible();
    const upgraded = await page.request.get("/api/billing").then((response) => response.json());
    expect(upgraded.remaining).toBe(upgraded.limit - allowance.limit);
    await panel.getByRole("button", { name: "Cancel subscription" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(panel.getByText(/cancelled.*Premium access through/)).toBeVisible();
    const cancelled = await page.request.get("/api/billing").then((response) => response.json());
    expect(new Date(cancelled.subscriptions[0].paidThrough).getTime()).toBe(end * 1000);
    expect(cancelled.plan).toBe("Premium");
  } finally {
    try {
      await db.billingEvent.deleteMany({ where: { provider: "fake", reference } });
      if (user) await db.user.delete({ where: { id: user.id } });
    } finally { await db.$disconnect(); }
  }
});
