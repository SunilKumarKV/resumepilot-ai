import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Environment } from "../config/environment.js";
import type { BillingInterval, BillingProvider, BillingSubscription } from "../generated/prisma/client.js";

export const providerKey = z.enum(["stripe", "razorpay", "fake"]);
export const intervalKey = z.enum(["month", "year"]);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);
const eventId = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/);
const seconds = z.number().int().nonnegative().max(253402300799);
const optionalTime = seconds.nullish();
const amount = z.number().int().nonnegative().max(2_147_483_647);
const currency = z.string().regex(/^[a-zA-Z]{3}$/).transform((value) => value.toUpperCase());
const reference = z.object({ rp_checkout: z.uuid().optional() }).nullish();
const stripeVersion = "2026-12-16.endive";
const fakeSecret = "resumepilot-local-billing-fixture";

export type Offer = { provider: BillingProvider; interval: BillingInterval; id: string; amount: number; currency: string; totalCount?: number };
export type Notice = { reference: string; externalId?: string; checkoutId?: string; fixture?: z.infer<typeof fakeEvent> };
type Payment = { reference: string; state: string; amount: number; currency: string; invoiceUrl: string | null; occurredAt: Date; periodStart?: Date | null; periodEnd?: Date | null };
export type Snapshot = { externalId?: string; checkoutId?: string; localId?: string; priceId?: string; state: string;
  paidThrough: Date | null; observedAt: Date; payments: Payment[] };
const fakeEvent = z.strictObject({ id: eventId, subscription: id, at: seconds,
  state: z.enum(["active", "past_due", "cancelled", "expired"]), until: optionalTime });

function verifyHmac(secret: string, bytes: Buffer, signature: string | undefined, prefix = "") {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const digest = createHmac("sha256", secret).update(prefix).update(bytes).digest();
  return timingSafeEqual(digest, Buffer.from(signature, "hex"));
}

function safeLink(value: string | null | undefined, hosts: string[]) {
  if (!value || value.length > 1000) return null;
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password && !url.port && hosts.includes(url.hostname) ? value : null;
}
const toDate = (value?: number | null) => value ? new Date(value * 1000) : null;

export class BillingGateways {
  constructor(private readonly env: Environment) {}

  offers(): Offer[] {
    if (this.env.BILLING_MODE === "fake") {
      return intervalKey.options.map((interval) => ({ provider: "fake", interval, id: `fake_${interval}`,
        amount: interval === "month" ? 900 : 9000, currency: "USD" }));
    }
    if (this.env.BILLING_MODE !== "sandbox") return [];
    const offers: Offer[] = [];
    for (const provider of ["stripe", "razorpay"] as const) {
      for (const interval of intervalKey.options) {
        const configured = this.env.BILLING_OFFERS[provider]?.[interval];
        if (configured) offers.push({ ...configured, interval, provider });
      }
    }
    return offers;
  }

  accepts(provider: BillingProvider) {
    if (provider === "fake") return this.env.BILLING_MODE === "fake";
    return this.env.BILLING_MODE === "sandbox" && Boolean(provider === "stripe" ?
      this.env.STRIPE_TEST_SECRET_KEY && this.env.STRIPE_WEBHOOK_SECRET :
      this.env.RAZORPAY_TEST_KEY_ID && this.env.RAZORPAY_TEST_KEY_SECRET && this.env.RAZORPAY_WEBHOOK_SECRET);
  }

  private async api(provider: "stripe" | "razorpay", path: string,
    options: { method?: string; body?: URLSearchParams | object; idempotency?: string } = {}) {
    if (!this.accepts(provider)) throw new Error("provider_unavailable");
    const stripe = provider === "stripe";
    const endpoint = stripe ? "https://api.stripe.com/v1" : "https://api.razorpay.com/v1";
    const secret = stripe ? `${this.env.STRIPE_TEST_SECRET_KEY}:` : `${this.env.RAZORPAY_TEST_KEY_ID}:${this.env.RAZORPAY_TEST_KEY_SECRET}`;
    const headers: Record<string, string> = { Authorization: `Basic ${Buffer.from(secret).toString("base64")}` };
    if (stripe) headers["Stripe-Version"] = stripeVersion;
    if (options.idempotency) headers["Idempotency-Key"] = options.idempotency;
    if (options.body) headers["Content-Type"] = stripe ? "application/x-www-form-urlencoded" : "application/json";
    const response = await fetch(endpoint + path, {
      method: options.method ?? "GET", signal: AbortSignal.timeout(4500), redirect: "error", headers,
      body: options.body instanceof URLSearchParams ? options.body : options.body ? JSON.stringify(options.body) : undefined,
    });
    if (!response.ok) throw new Error("provider_unavailable");
    return response.json() as Promise<unknown>;
  }

  async checkout(row: BillingSubscription, offer: Offer) {
    const back = new URL("/settings?billing=pending", this.env.WEB_ORIGIN);
    if (row.provider === "fake") {
      return { url: back.href, checkoutId: row.id, externalId: row.id };
    }
    if (row.provider === "stripe") {
      const price = z.object({ unit_amount: amount, currency, active: z.literal(true), livemode: z.literal(false),
        recurring: z.object({ interval: intervalKey, interval_count: z.literal(1) }) })
        .parse(await this.api("stripe", `/prices/${id.parse(offer.id)}`));
      if (price.unit_amount !== offer.amount || price.currency !== offer.currency || price.recurring.interval !== offer.interval) {
        throw new Error("price_mismatch");
      }
      const session = z.object({ id, url: z.string(), livemode: z.literal(false) })
        .parse(await this.api("stripe", "/checkout/sessions", { method: "POST", idempotency: row.id, body: new URLSearchParams({
          mode: "subscription", success_url: back.href, cancel_url: back.href,
          expires_at: String(Math.floor(row.createdAt.getTime() / 1000) + 2700),
          "line_items[0][price]": offer.id, "line_items[0][quantity]": "1",
          "metadata[rp_checkout]": row.id, "subscription_data[metadata][rp_checkout]": row.id,
        }) }));
      const url = safeLink(session.url, ["checkout.stripe.com"]);
      if (!url) throw new Error("provider_invalid");
      return { url, checkoutId: session.id };
    }
    const plan = z.object({ period: z.enum(["monthly", "yearly"]), interval: z.literal(1),
      item: z.object({ amount, currency }) }).parse(await this.api("razorpay", `/plans/${id.parse(offer.id)}`));
    if (plan.item.amount !== offer.amount || plan.item.currency !== offer.currency || plan.period !== `${offer.interval}ly`) {
      throw new Error("price_mismatch");
    }
    const created = z.object({ id, short_url: z.string() }).parse(await this.api("razorpay", "/subscriptions", {
      method: "POST", body: { plan_id: offer.id, quantity: 1, customer_notify: false,
        total_count: offer.totalCount ?? (offer.interval === "month" ? 12 : 3),
        expire_by: Math.floor(Date.now() / 1000) + 3600, notes: { rp_checkout: row.id } },
    }));
    const url = safeLink(created.short_url, ["rzp.io", "razorpay.com", "rzp.in"]);
    if (!url) throw new Error("provider_invalid");
    return { url, externalId: created.id };
  }

  notice(provider: BillingProvider, raw: Buffer, headers: Record<string, string | string[] | undefined>): Notice | null {
    const header = (name: string) => typeof headers[name] === "string" ? headers[name] : undefined;
    if (provider === "stripe") {
      const entries = header("stripe-signature")?.split(",").map((part) => part.split("=")) ?? [];
      const times = entries.filter(([key]) => key === "t");
      const time = times[0]?.[1];
      if (times.length !== 1 || !time || !/^\d{10}$/.test(time) || Math.abs(Date.now() / 1000 - Number(time)) > 300 ||
          !entries.some(([key, sig]) => key === "v1" && verifyHmac(this.env.STRIPE_WEBHOOK_SECRET!, raw, sig, `${time}.`))) {
        throw new Error("Invalid webhook signature");
      }
      const event = z.object({ id: eventId, livemode: z.literal(false), type: z.string(),
        data: z.object({ object: z.record(z.string(), z.unknown()) }) }).parse(JSON.parse(raw.toString("utf8")));
      const object = event.data.object;
      if (["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.expired"].includes(event.type)) {
        return { reference: event.id, checkoutId: id.parse(object.id), externalId: id.nullish().parse(object.subscription) ?? undefined };
      }
      if (["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted",
        "invoice.paid", "invoice.payment_failed", "invoice.voided"].includes(event.type)) {
        const parent = z.object({ subscription_details: z.object({ subscription: id }).nullish() }).nullish().parse(object.parent);
        const externalId = event.type.startsWith("customer.") ? id.parse(object.id) :
          parent?.subscription_details?.subscription ?? id.nullish().parse(object.subscription);
        return externalId ? { reference: event.id, externalId } : null;
      }
      return null;
    }
    if (provider === "razorpay") {
      if (!verifyHmac(this.env.RAZORPAY_WEBHOOK_SECRET!, raw, header("x-razorpay-signature"))) throw new Error("Invalid webhook signature");
      const event = z.object({ event: z.string(), payload: z.object({
        subscription: z.object({ entity: z.object({ id }) }).optional(),
      }) }).parse(JSON.parse(raw.toString("utf8")));
      const relevant = ["subscription.authenticated", "subscription.activated", "subscription.charged", "subscription.pending",
        "subscription.halted", "subscription.cancelled", "subscription.completed", "subscription.updated", "subscription.paused", "subscription.resumed"];
      return relevant.includes(event.event) && event.payload.subscription ?
        { reference: eventId.parse(header("x-razorpay-event-id")), externalId: event.payload.subscription.entity.id } : null;
    }
    if (!verifyHmac(fakeSecret, raw, header("x-fake-signature"))) throw new Error("Invalid webhook signature");
    const fixture = fakeEvent.parse(JSON.parse(raw.toString("utf8")));
    return { reference: fixture.id, externalId: fixture.subscription, fixture };
  }

  async snapshot(provider: BillingProvider, notice: Pick<Notice, "externalId" | "checkoutId" | "fixture">): Promise<Snapshot | null> {
    const observedAt = new Date();
    if (provider === "fake") {
      const { subscription, state, until, at, id: referenceId } = fakeEvent.parse(notice.fixture);
      return { externalId: subscription, state, observedAt: new Date(at * 1000), paidThrough: toDate(until),
        payments: state === "active" || state === "past_due" ? [{ reference: referenceId, state: state === "active" ? "paid" : "failed",
          currency: "USD", amount: 900, invoiceUrl: null, occurredAt: new Date(at * 1000), periodEnd: toDate(until) }] : [] };
    }
    if (provider === "stripe") {
      let externalId = notice.externalId;
      if (notice.checkoutId) {
        const session = z.object({ livemode: z.literal(false), subscription: id.nullable(), status: z.string(), metadata: reference })
          .parse(await this.api("stripe", `/checkout/sessions/${id.parse(notice.checkoutId)}`));
        if (session.status === "expired" && !session.subscription) return { checkoutId: notice.checkoutId,
          localId: session.metadata?.rp_checkout, state: "expired", paidThrough: null, observedAt, payments: [] };
        if (!session.subscription) return null;
        externalId = session.subscription;
      }
      if (!externalId) return null;
      const subscription = z.object({ id, livemode: z.literal(false), metadata: reference, status: z.string(), cancel_at_period_end: z.boolean(),
        items: z.object({ data: z.array(z.object({ price: z.object({ id }) })).length(1) }) })
        .parse(await this.api("stripe", `/subscriptions/${id.parse(externalId)}`));
      const invoices = z.object({ data: z.array(z.object({
        id, livemode: z.literal(false), status: z.string().nullable(), attempt_count: z.number().int().default(0),
        created: seconds, amount_paid: amount, amount_due: amount, currency,
        hosted_invoice_url: z.string().nullish(),
        lines: z.object({ data: z.array(z.object({ period: z.object({ start: optionalTime, end: seconds }), amount: z.number(),
          pricing: z.object({ price_details: z.object({ price: id }).nullish() }).nullish(),
          price: z.object({ id }).nullish(),
        })) }),
      })).max(20) }).parse(await this.api("stripe", `/invoices?subscription=${externalId}&limit=20`));
      const priceId = subscription.items.data[0].price.id;
      const matchingPeriods = (item: (typeof invoices.data)[number]) => item.lines.data
        .filter((line) => line.amount > 0 && (line.pricing?.price_details?.price ?? line.price?.id) === priceId)
        .map((line) => line.period);
      const paidUntil = invoices.data.filter((item) => item.status === "paid" && item.amount_paid > 0)
        .flatMap((item) => matchingPeriods(item).map((period) => period.end));
      const state = ({ canceled: "cancelled", incomplete_expired: "expired", past_due: "past_due", unpaid: "past_due",
        paused: "past_due", active: subscription.cancel_at_period_end ? "ending" : "active" } as Record<string, string>)[subscription.status] ?? "pending";
      return { externalId: subscription.id, checkoutId: notice.checkoutId, localId: subscription.metadata?.rp_checkout, priceId,
        state, paidThrough: toDate(Math.max(0, ...paidUntil)), observedAt, payments: invoices.data.filter((item) =>
          item.status === "paid" || item.status === "uncollectible" || (item.status === "open" && item.attempt_count > 0))
          .map((item) => {
            const periods = matchingPeriods(item);
            return { reference: item.id, state: item.status === "paid" ? "paid" : "failed",
              amount: item.status === "paid" ? item.amount_paid : item.amount_due, currency: item.currency,
              invoiceUrl: safeLink(item.hosted_invoice_url, ["invoice.stripe.com", "pay.stripe.com"]), occurredAt: new Date(item.created * 1000),
              periodStart: periods.length === 1 ? toDate(periods[0].start) : null,
              periodEnd: toDate(Math.max(0, ...periods.map((period) => period.end))),
            };
          }) };
    }
    const externalId = id.parse(notice.externalId);
    const subscription = z.object({ id, notes: reference.or(z.array(z.unknown()).length(0)), status: z.string(), plan_id: id })
      .parse(await this.api("razorpay", `/subscriptions/${externalId}`));
    const invoices = z.object({ items: z.array(z.object({
      id, subscription_id: id, status: z.string(), amount_paid: amount, amount: amount, currency: z.string().nullish(),
      short_url: z.string().nullish(), billing_start: optionalTime, billing_end: optionalTime, created_at: seconds,
    })).max(100) }).parse(await this.api("razorpay", `/invoices?subscription_id=${externalId}&count=20`));
    const scoped = invoices.items.filter((item) => item.subscription_id === externalId);
    const paid = scoped.filter((item) => item.status === "paid" && item.amount_paid > 0);
    const paidUntil = Math.max(0, ...paid.map((item) => item.billing_end ?? 0));
    const state = ({ active: "active", cancelled: "cancelled", completed: "cancelled", expired: "expired",
      pending: "past_due", halted: "past_due", paused: "past_due" } as Record<string, string>)[subscription.status] ?? "pending";
    return { externalId: subscription.id, localId: Array.isArray(subscription.notes) ? undefined : subscription.notes?.rp_checkout,
      priceId: subscription.plan_id, state, paidThrough: toDate(paidUntil), observedAt,
      payments: scoped.filter((item) => item.status === "paid" || item.status === "expired")
        .map((item) => ({ reference: item.id, state: item.status === "paid" ? "paid" : "failed",
          amount: item.status === "paid" ? item.amount_paid : item.amount, currency: item.currency?.toUpperCase() || "",
          invoiceUrl: safeLink(item.short_url, ["rzp.io", "razorpay.com", "rzp.in"]), occurredAt: new Date(item.created_at * 1000), periodStart: toDate(item.billing_start), periodEnd: toDate(item.billing_end) })) };
  }

  async cancel(row: BillingSubscription) {
    if (row.provider === "fake") return;
    if (row.provider === "stripe" && !row.externalId) {
      const checkoutId = id.parse(row.checkoutId);
      const result = z.object({ id, livemode: z.literal(false), status: z.literal("expired") })
        .parse(await this.api("stripe", `/checkout/sessions/${checkoutId}/expire`, { method: "POST" }));
      if (result.id !== checkoutId) throw new Error("provider_invalid");
      return;
    }
    const externalId = id.parse(row.externalId);
    if (row.provider === "stripe") {
      const result = z.object({ id, livemode: z.literal(false), status: z.literal("canceled") })
        .parse(await this.api("stripe", `/subscriptions/${externalId}`, { method: "DELETE" }));
      if (result.id !== externalId) throw new Error("provider_invalid");
    } else {
      const result = z.object({ id, status: z.literal("cancelled") })
        .parse(await this.api("razorpay", `/subscriptions/${externalId}/cancel`, { method: "POST", body: { cancel_at_cycle_end: false } }));
      if (result.id !== externalId) throw new Error("provider_invalid");
    }
  }
}
