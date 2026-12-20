import { createHmac, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { DatabaseService } from "../apps/api/dist/database/database.module.js";
import { extractPdf } from "../apps/api/dist/resumes/extract-pdf.js";
import { readFile } from "node:fs/promises";

test.skip(Boolean(process.env.E2E_BASE_URL), "Requires the local fake billing worker.");

test("downloads a sandbox invoice after the provider confirms a paid period", async ({ page, baseURL }) => {
  const db = new DatabaseService({ DATABASE_URL: process.env.DATABASE_URL });
  const headers = { Origin: baseURL };
  const account = { email: `invoice-${randomUUID()}@example.test`, password: "Synthetic-Invoice-2026" };
  const reference = randomUUID();
  try {
    expect((await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Invoice candidate" } })).status()).toBe(201);
    expect((await page.request.post("/api/auth/login", { headers, data: account })).status()).toBe(200);
    expect((await page.request.post("/api/billing/checkout", { headers, data: { provider: "fake", interval: "month" } })).status()).toBe(201);
    const subscription = await db.billingSubscription.findFirstOrThrow({ where: { user: { email: account.email } } });
    const at = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({ id: reference, subscription: subscription.id, state: "active", at, until: at + 604800 });
    const signature = createHmac("sha256", "resumepilot-local-billing-fixture").update(payload).digest("hex");
    const api = process.env.E2E_API_BASE_URL ?? "http://127.0.0.1:44009";
    expect((await page.request.post(`${api}/billing/webhooks/fake`, {
      headers: { "Content-Type": "application/json", "x-fake-signature": signature }, data: payload,
    })).status()).toBe(204);
    await expect.poll(async () => (await (await page.request.get("/api/billing/invoices")).json()).length).toBe(1);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/settings");
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download sandbox invoice PDF" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("resumepilot-invoice.pdf");
    expect(await extractPdf(await readFile(await file.path()))).toContain("SANDBOX");
  } finally {
    await db.billingEvent.deleteMany({ where: { reference } });
    await db.user.deleteMany({ where: { email: account.email } });
    await db.$disconnect();
  }
});
