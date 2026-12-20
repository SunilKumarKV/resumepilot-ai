import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";

async function setup(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  async function send(path, method = "GET", body, cookie, origin = process.env.WEB_ORIGIN ?? "http://localhost:3000") {
    const headers = new Headers({ Origin: origin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  }
  async function candidate() {
    const email = `billing-export-${randomUUID()}@example.test`;
    emails.push(email);
    const input = { email, password: "Synthetic-Career-2026" };
    assert.equal((await send("/auth/register", "POST", { ...input, displayName: "Synthetic Candidate" })).status, 201);
    const response = await send("/auth/login", "POST", input);
    assert.equal(response.status, 200);
    return { id: (await response.json()).id, cookie: response.headers.get("set-cookie").split(";")[0] };
  }
  return { db, send, candidate };
}

const periodStart = new Date("2026-11-01T00:00:00Z");
const periodEnd = new Date("2026-12-01T00:00:00Z");
const issuedAt = new Date("2026-11-01T01:00:00Z");

async function addBilling(db, userId, amount) {
  const subscription = await db.billingSubscription.create({ data: {
    userId, provider: "fake", interval: "month", priceId: "private-price-id", currency: "USD", amount,
    externalId: randomUUID(), checkoutId: randomUUID(), checkoutUrl: "https://example.test/private-checkout-token",
  } });
  const payment = await db.billingPayment.create({ data: {
    subscriptionId: subscription.id, reference: "private-provider-payment", state: "paid", amount, currency: "USD",
    occurredAt: issuedAt, invoiceUrl: "https://example.test/private-provider-invoice",
  } });
  const invoice = await db.billingInvoice.create({ data: {
    paymentId: payment.id, amount, currency: "USD", periodStart, periodEnd, issuedAt, sandbox: true,
  } });
  return { subscription, payment, invoice };
}

test("account export includes only the owner's billing payment and invoice fields", async (t) => {
  const { db, send, candidate } = await setup(t);
  const owner = await candidate();
  const other = await candidate();
  await addBilling(db, owner.id, 900);
  await addBilling(db, other.id, 7300);

  const response = await send("/account/export", "GET", undefined, owner.cookie);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const data = await response.json();
  assert.deepEqual(data.billingSubscriptions, [{ payments: [{
    state: "paid", amount: 900, currency: "USD", occurredAt: issuedAt.toISOString(),
    invoice: { amount: 900, currency: "USD", periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(), issuedAt: issuedAt.toISOString(), sandbox: true },
  }] }]);
  assert.doesNotMatch(JSON.stringify(data), /private-price-id|private-checkout-token|private-provider-payment|private-provider-invoice/);
});

test("deleting an account through the API removes its payments and invoices only", async (t) => {
  const { db, send, candidate } = await setup(t);
  const owner = await candidate();
  const other = await candidate();
  const owned = await addBilling(db, owner.id, 900);
  const unrelated = await addBilling(db, other.id, 7300);

  const response = await send("/account", "DELETE", { currentPassword: "Synthetic-Career-2026" }, owner.cookie);
  assert.equal(response.status, 204);
  assert.equal(await db.billingSubscription.count({ where: { id: owned.subscription.id } }), 0);
  assert.equal(await db.billingPayment.count({ where: { id: owned.payment.id } }), 0);
  assert.equal(await db.billingInvoice.count({ where: { id: owned.invoice.id } }), 0);
  assert.equal(await db.billingPayment.count({ where: { id: unrelated.payment.id } }), 1);
  assert.equal(await db.billingInvoice.count({ where: { id: unrelated.invoice.id } }), 1);
});
