import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { Billing } from "../dist/billing/billing.service.js";
import { DatabaseService } from "../dist/database/database.module.js";

const origin = "http://localhost:3000";

test("records only verified paid periods and restricts invoice PDFs to their owner", async (t) => {
  const config = { NODE_ENV: "test", WEB_ORIGIN: origin, AI_PROVIDER: "fake", BILLING_MODE: "fake",
    AI_FREE_MONTHLY: "2", AI_PREMIUM_MONTHLY: "10", RATE_LIMIT_BACKEND: "memory" };
  const old = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  Object.assign(process.env, config);
  let app;
  try { app = await NestFactory.create(AppModule, { logger: false, rawBody: true, abortOnError: false }); }
  finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
  const db = app.get(DatabaseService);
  const billing = app.get(Billing);
  const users = [];
  t.after(async () => {
    try {
      await db.user.deleteMany({ where: { id: { in: users } } });
    } finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const address = await app.getUrl();
  function request(path, { cookie, method = "GET", input, headers = {} } = {}) {
    return fetch(address + path, { method, headers: {
      Origin: origin, ...(cookie && { Cookie: cookie }), ...(input && { "Content-Type": "application/json" }), ...headers,
    }, body: input === undefined ? undefined : typeof input === "string" ? input : JSON.stringify(input) });
  }
  async function user() {
    const credentials = { email: `billing-${randomUUID()}@example.test`, password: "Synthetic-Billing-36" };
    assert.equal((await request("/auth/register", { method: "POST", input: { ...credentials, displayName: "Billing fixture" } })).status, 201);
    const response = await request("/auth/login", { method: "POST", input: credentials });
    assert.equal(response.status, 200);
    const { id } = await response.json();
    users.push(id);
    return { id, cookie: response.headers.get("set-cookie").split(";")[0] };
  }
  const payer = await user();
  const stranger = await user();
  assert.equal((await request("/billing/checkout", { ...payer, method: "POST", input: { provider: "fake", interval: "month" } })).status, 201);
  const subscription = await db.billingSubscription.findFirstOrThrow({ where: { userId: payer.id } });
  const at = Math.floor(Date.now() / 1000);
  const until = at + 7 * 86400;
  async function event(state, time) {
    const fixture = { id: randomUUID(), subscription: subscription.id, state, at: time, until };
    const snapshot = await billing.gateways.snapshot("fake", { fixture });
    for (let i = 0; i < 2; i++) {
      await db.$transaction(async (tx) => {
        const current = await tx.billingSubscription.findUniqueOrThrow({ where: { id: subscription.id } });
        await billing.apply(tx, current, snapshot);
      });
    }
  }
  await event("past_due", at);
  assert.deepEqual(await (await request("/billing/invoices", payer)).json(), []);
  await event("active", at + 1);
  const rows = await (await request("/billing/invoices", payer)).json();
  assert.equal(rows.length, 1);
  const [{ id, sandbox, periodEnd }] = rows;
  assert.equal(sandbox, true);
  assert.equal(periodEnd, new Date(until * 1000).toISOString());
  assert.deepEqual(await (await request("/billing/invoices", stranger)).json(), []);
  assert.equal((await request(`/billing/invoices/${id}`, stranger)).status, 404);
  assert.equal((await request(`/billing/invoices/${id}`)).status, 401);
  const pdf = await request(`/billing/invoices/${id}`, payer);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("cache-control"), "private, no-store");
  assert.match(pdf.headers.get("content-disposition"), /attachment/);
  const { extractPdf } = await import("../dist/resumes/extract-pdf.js");
  const text = await extractPdf(Buffer.from(await pdf.arrayBuffer()));
  assert.match(text, /SANDBOX/);
  assert.match(text, /Tax calculation is not implemented/);
  await db.user.delete({ where: { id: payer.id } });
  assert.equal(await db.billingInvoice.count({ where: { id } }), 0);
});
