import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { Billing } from "../dist/billing/billing.service.js";
import { Allowance, billingMonth } from "../dist/billing/allowance.js";
import { BillingGateways } from "../dist/billing/gateways.js";
import { DatabaseService } from "../dist/database/database.module.js";

const origin = "http://localhost:3000";
const hmac = (secret, body) => createHmac("sha256", secret).update(body).digest("hex");

test("Free defaults, atomic usage, verified reconciliation, cancellation, and account isolation", async (t) => {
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
  const quota = app.get(Allowance);
  const users = [];
  const events = [];
  t.after(async () => {
    try {
      await db.billingEvent.deleteMany({ where: { reference: { in: events } } });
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
  assert.deepEqual(await quota.status(payer.id), { plan: "Free", limit: 2, remaining: 2, resetsAt: billingMonth().resetsAt });
  const reservations = await Promise.allSettled(Array.from({ length: 8 }, () => quota.reserve(payer.id)));
  assert.equal(reservations.filter(({ status }) => status === "fulfilled").length, 2);
  assert.equal(reservations.filter((result) => result.status === "rejected" && result.reason.getStatus() === 429).length, 6);
  assert.equal((await quota.status(stranger.id)).remaining, 2);

  const resume = await db.resume.create({ data: { userId: payer.id, fileName: "Synthetic.pdf", fileSize: 10, extractedText: "Skills: SQL" } });
  const input = { consent: true, provider: "fake", requestId: randomUUID() };
  const submit = () => request(`/resumes/${resume.id}/analysis/jobs`, { ...payer, method: "POST", input });
  assert.equal((await submit()).status, 429);
  assert.equal((await request(`/resumes/${resume.id}`, payer)).status, 200);

  const checkout = (interval = "month") => request("/billing/checkout", { ...payer, method: "POST", input: { provider: "fake", interval } });
  const replies = await Promise.all([checkout(), checkout("year")]);
  assert.deepEqual(replies.map((response) => response.status).sort(), [201, 409]);
  const row = await db.billingSubscription.findFirstOrThrow({ where: { userId: payer.id } });
  assert.equal((await quota.status(payer.id)).plan, "Free");
  assert.equal((await request(`/billing/${row.id}/cancel`, { ...stranger, method: "POST" })).status, 404);
  assert.equal((await request("/admin/subscriptions", payer)).status, 403);
  const isolated = await request("/billing", stranger).then((response) => response.json());
  assert.deepEqual(isolated.subscriptions, []);

  const now = Math.floor(Date.now() / 1000);
  const periodEnd = now + 6000;
  const renewedEnd = periodEnd + 6000;
  function event(state, at, until, id = randomUUID()) {
    events.push(id);
    const input = JSON.stringify({ id, subscription: row.id, at, state, until });
    return { method: "POST", input, headers: { "x-fake-signature": hmac("resumepilot-local-billing-fixture", input) } };
  }
  const disabledReference = randomUUID();
  events.push(disabledReference);
  await db.billingEvent.create({ data: { provider: "stripe", reference: disabledReference, availableAt: new Date(0) } });
  const signed = event("active", now, periodEnd);
  assert.equal((await request("/billing/webhooks/fake", { ...signed, headers: {} })).status, 400);
  assert.equal((await request("/billing/webhooks/fake", signed)).status, 204);
  assert.equal((await request("/billing/webhooks/fake", signed)).status, 204);
  assert.equal(await billing.processOne(), true);
  assert.equal(await billing.processOne(), false);
  const disabled = await db.billingEvent.findUniqueOrThrow({
    where: { provider_reference: { provider: "stripe", reference: disabledReference } },
  });
  assert.equal(disabled.attempts, 0);
  assert.equal(disabled.finishedAt, null);
  assert.equal((await quota.status(payer.id)).plan, "Premium");
  assert.equal((await quota.status(payer.id)).remaining, 8);

  let accepted = await submit();
  assert.equal(accepted.status, 202);
  const jobId = (await accepted.json()).id;
  accepted = await submit();
  assert.equal(accepted.status, 202);
  assert.equal((await accepted.json()).id, jobId);
  assert.equal((await quota.status(payer.id)).remaining, 7);

  for (const delivery of [event("active", now + 2, renewedEnd), event("past_due", now + 1, null)]) {
    assert.equal((await request("/billing/webhooks/fake", delivery)).status, 204);
    assert.equal(await billing.processOne(), true);
  }
  let status = await request("/billing", payer).then((response) => response.json());
  assert.equal(status.subscriptions[0].state, "active");
  assert.equal(new Date(status.subscriptions[0].paidThrough).getTime(), renewedEnd * 1000);
  assert.equal(status.payments.length, 2);
  assert.equal((await request("/billing/webhooks/fake", event("past_due", now + 3, null))).status, 204);
  await billing.processOne();
  status = await request("/billing", payer).then((response) => response.json());
  assert.equal(status.subscriptions[0].state, "past_due");
  assert.equal(status.plan, "Premium");
  assert.ok(status.payments.some((payment) => payment.state === "failed"));
  assert.equal((await request(`/billing/${row.id}/cancel`, { ...payer, method: "POST" })).status, 201);
  status = await request("/billing", payer).then((response) => response.json());
  assert.equal(status.subscriptions[0].state, "cancelled");
  assert.equal(new Date(status.subscriptions[0].paidThrough).getTime(), renewedEnd * 1000);
  await db.billingSubscription.update({ where: { id: row.id }, data: { paidThrough: new Date(0) } });
  assert.equal((await quota.status(payer.id)).plan, "Free");

});

test("Stripe and Razorpay verify raw signatures and normalize provider-hosted sandbox responses", async (t) => {
  const stripeSecret = "whsec_fixture";
  const razorSecret = "razor-fixture";
  const gateways = new BillingGateways({ BILLING_MODE: "sandbox", WEB_ORIGIN: origin,
    STRIPE_TEST_SECRET_KEY: "sk_test_fixture", STRIPE_WEBHOOK_SECRET: stripeSecret,
    RAZORPAY_TEST_KEY_ID: "rzp_test_fixture", RAZORPAY_TEST_KEY_SECRET: "fixture", RAZORPAY_WEBHOOK_SECRET: razorSecret });
  const now = Math.floor(Date.now() / 1000);
  const stripe = JSON.stringify({ id: "evt_1", type: "invoice.paid", livemode: false,
    data: { object: { parent: { subscription_details: { subscription: "sub_stripe" } } } } });
  const stripeHeaders = { "stripe-signature": `t=${now},v1=${hmac(stripeSecret, `${now}.${stripe}`)}` };
  assert.equal(gateways.notice("stripe", Buffer.from(stripe), stripeHeaders).externalId, "sub_stripe");
  assert.throws(() => gateways.notice("stripe", Buffer.from(stripe + " "), stripeHeaders));
  const old = now - 360;
  assert.throws(() => gateways.notice("stripe", Buffer.from(stripe), {
    "stripe-signature": `t=${old},v1=${hmac(stripeSecret, `${old}.${stripe}`)}`,
  }));
  const razor = JSON.stringify({ event: "subscription.charged", payload: { subscription: { entity: { id: "sub_razor" } } } });
  const razorHeaders = { "x-razorpay-event-id": "evt_razor", "x-razorpay-signature": hmac(razorSecret, razor) };
  assert.equal(gateways.notice("razorpay", Buffer.from(razor), razorHeaders).reference, "evt_razor");
  assert.throws(() => gateways.notice("razorpay", Buffer.from(razor + " "), razorHeaders));

  const reference = randomUUID();
  const end = now + 9000;
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    const payloads = {
      "api.stripe.com/v1/prices/price_s": { unit_amount: 900, currency: "usd", active: true, livemode: false,
        recurring: { interval: "month", interval_count: 1 } },
      "api.stripe.com/v1/subscriptions/sub_stripe": options.method === "DELETE" ?
        { id: "sub_stripe", livemode: false, status: "canceled" } :
        { id: "sub_stripe", livemode: false, status: "active", cancel_at_period_end: false,
          metadata: { rp_checkout: reference }, items: { data: [{ price: { id: "price_s" } }] } },
      "api.stripe.com/v1/invoices": { data: [{ id: "in_1", livemode: false, status: "paid", created: now,
        amount_paid: 900, amount_due: 900, currency: "usd", hosted_invoice_url: "https://invoice.stripe.com/i",
        lines: { data: [{ amount: 900, period: { end }, pricing: { price_details: { price: "price_s" } } }] } }] },
      "api.razorpay.com/v1/plans/plan_r": { period: "yearly", interval: 1, item: { amount: 10000, currency: "INR" } },
      "api.razorpay.com/v1/subscriptions/sub_razor": { id: "sub_razor", status: "active", plan_id: "plan_r",
        notes: { rp_checkout: reference }, current_end: end, paid_count: 1 },
      "api.razorpay.com/v1/invoices": { items: [{ id: "inv_r", subscription_id: "sub_razor", status: "paid",
        amount_paid: 10000, amount: 10000, currency: "INR", billing_end: end, created_at: now, short_url: "https://rzp.io/i/invoice" }] },
      "api.razorpay.com/v1/subscriptions/sub_razor/cancel": { id: "sub_razor", status: "cancelled" },
    };
    if (url.pathname === "/v1/checkout/sessions") {
      assert.equal(options.headers["Idempotency-Key"], reference);
      assert.equal(options.body.get("mode"), "subscription");
      return Response.json({ id: "cs_test_1", url: "https://checkout.stripe.com/c/test", livemode: false });
    }
    if (url.hostname === "api.razorpay.com" && url.pathname === "/v1/subscriptions") {
      assert.equal(JSON.parse(options.body).notes.rp_checkout, reference);
      return Response.json({ id: "sub_razor", short_url: "https://rzp.io/rzp/test" });
    }
    assert.ok(Object.hasOwn(payloads, url.hostname + url.pathname), url.pathname);
    return Response.json(payloads[url.hostname + url.pathname]);
  });
  const stripeCheckout = await gateways.checkout({ id: reference, provider: "stripe", createdAt: new Date() },
    { id: "price_s", interval: "month", currency: "USD", amount: 900 });
  assert.equal(stripeCheckout.checkoutId, "cs_test_1");
  const razorCheckout = await gateways.checkout({ id: reference, provider: "razorpay" },
    { id: "plan_r", interval: "year", currency: "INR", amount: 10000 });
  assert.equal(razorCheckout.externalId, "sub_razor");
  for (const [provider, externalId] of [["stripe", "sub_stripe"], ["razorpay", "sub_razor"]]) {
    const snapshot = await gateways.snapshot(provider, { externalId });
    assert.equal(snapshot.localId, reference);
    assert.equal(snapshot.paidThrough.getTime(), end * 1000);
    assert.equal(snapshot.payments[0].state, "paid");
    assert.ok(snapshot.payments[0].invoiceUrl);
    await gateways.cancel({ provider, externalId });
  }
});
