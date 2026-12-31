import { productionBillingVisibility } from "./production-billing.js";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";
import { validate } from "../accounts/validation.js";
import { lockPlatformAdmins } from "../accounts/platform-access.js";
import { requirePlatformAdmin } from "../admin/operations.js";
import { API_ENVIRONMENT, type Environment } from "../config/environment.js";
import { DatabaseService } from "../database/database.module.js";
import { Prisma, type BillingEvent, type BillingSubscription } from "../generated/prisma/client.js";
import { Allowance } from "./allowance.js";
import { BillingGateways, intervalKey, providerKey, type Snapshot } from "./gateways.js";

const terminal = ["cancelled", "expired"];
const checkoutSchema = z.strictObject({ provider: providerKey, interval: intervalKey });
const publicSubscription = { id: true, provider: true, interval: true, state: true, paidThrough: true, createdAt: true } as const;
const safePayments = { id: true, state: true, amount: true, currency: true, invoiceUrl: true, occurredAt: true } as const;
const temporary = () => new ServiceUnavailableException("The payment provider is temporarily unavailable. Check billing status before retrying.");
const maxAttempts = 8;

@Injectable()
export class Billing {
  readonly gateways: BillingGateways;
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(Allowance) private readonly allowance: Allowance,
    @Inject(API_ENVIRONMENT) private readonly env: Environment) {
    this.gateways = new BillingGateways(env);
  }

  async status(userId: string) {
    const production = this.env.NODE_ENV === "production";
    const subscription = { userId, ...productionBillingVisibility(production) };
    const [allowance, subscriptions, payments] = await Promise.all([
      this.allowance.status(userId),
      this.db.billingSubscription.findMany({ where: subscription, select: {
        ...publicSubscription, checkoutUrl: true, externalId: true, checkoutId: true, slot: true,
      }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5 }),
      this.db.billingPayment.findMany({ where: { subscription, ...(production && { NOT: { invoice: { is: { sandbox: true } } } }) }, select: safePayments,
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 30 }),
    ]);
    const offers = (this.env.NODE_ENV === "production" ? [] : this.gateways.offers()).map(({ provider, interval, amount, currency, totalCount }) => ({
      provider, interval, amount, currency, totalCount: provider === "razorpay" ? totalCount ?? (interval === "month" ? 12 : 3) : null,
    }));
    return { ...allowance, offers, payments, subscriptions: subscriptions.map(({ checkoutUrl, externalId, checkoutId, slot, ...row }) => ({
      ...row, checkoutUrl: this.env.NODE_ENV !== "production" && slot && row.state === "pending" ? checkoutUrl : null,
      canCancel: Boolean(slot && (externalId || (row.provider === "stripe" && checkoutId)) && this.gateways.accepts(row.provider) && !terminal.includes(row.state)),
      blocksCheckout: Boolean(slot && (!terminal.includes(row.state) || (row.paidThrough && row.paidThrough > new Date()))),
    })) };
  }

  async checkout(userId: string, body: unknown) {
    const { provider, interval } = validate(checkoutSchema, body);
    const offer = this.gateways.offers().find((item) => item.provider === provider && item.interval === interval);
    if (!offer) throw new BadRequestException("This sandbox billing offer is unavailable.");
    const reservation = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
      const current = await tx.billingSubscription.findUnique({ where: { userId_slot: { userId, slot: true } } });
      if (current) {
        if (current.state === "pending" && current.provider === provider && current.interval === interval && current.checkoutUrl) {
          return { row: current, reuse: true };
        }
        if (!terminal.includes(current.state) || (current.paidThrough && current.paidThrough > new Date())) {
          throw new ConflictException("A checkout or subscription already exists. Check its status before starting another.");
        }
        await tx.billingSubscription.update({ where: { id: current.id }, data: { slot: null } });
      }
      const row = await tx.billingSubscription.create({ data: { userId, provider, interval, slot: true,
        priceId: offer.id, amount: offer.amount, currency: offer.currency } });
      return { row, reuse: false };
    });
    if (reservation.reuse) return { url: reservation.row.checkoutUrl };
    try {
      const checkout = await this.gateways.checkout(reservation.row, offer);
      await this.db.billingSubscription.update({ where: { id: reservation.row.id }, data: {
        externalId: checkout.externalId, checkoutId: checkout.checkoutId, checkoutUrl: checkout.url,
      } });
      return { url: checkout.url };
    } catch {
      // An uncertain network response may have created a remote checkout. Retain the reservation.
      await this.db.billingSubscription.updateMany({ where: { id: reservation.row.id, state: "pending" },
        data: { state: "checkout_uncertain" } });
      throw temporary();
    }
  }

  async receive(path: string, raw: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    const provider = providerKey.safeParse(path);
    if (!provider.success || !this.gateways.accepts(provider.data)) throw new NotFoundException();
    if (!raw || raw.length > 100_000) throw new BadRequestException("Invalid webhook body.");
    let notice;
    try { notice = this.gateways.notice(provider.data, raw, headers); }
    catch { throw new BadRequestException("Invalid webhook signature or event."); }
    if (!notice) return;
    await this.db.billingEvent.createMany({ skipDuplicates: true, data: {
      provider: provider.data, reference: notice.reference, externalId: notice.externalId,
      checkoutId: notice.checkoutId, ...(notice.fixture && { fixture: notice.fixture }),
    } });
  }

  private async apply(tx: Prisma.TransactionClient, row: BillingSubscription, snapshot: Snapshot) {
    if ((row.externalId && snapshot.externalId && row.externalId !== snapshot.externalId) ||
        (row.checkoutId && snapshot.checkoutId && row.checkoutId !== snapshot.checkoutId) ||
        (snapshot.priceId && snapshot.priceId !== row.priceId)) {
      throw new Error("subscription_mismatch");
    }
    if (row.observedAt && row.observedAt > snapshot.observedAt) return;
    const paidThrough = row.paidThrough && (!snapshot.paidThrough || row.paidThrough > snapshot.paidThrough) ?
      row.paidThrough : snapshot.paidThrough;
    const state = terminal.includes(row.state) ? row.state : snapshot.state;
    await tx.billingSubscription.update({ where: { id: row.id }, data: {
      externalId: snapshot.externalId, checkoutId: snapshot.checkoutId, state, paidThrough,
      observedAt: snapshot.observedAt, checkoutUrl: state === "pending" ? row.checkoutUrl : null,
    } });
    for (const payment of snapshot.payments) {
      if (payment.currency && payment.currency !== row.currency) continue;
      const { reference, periodStart, periodEnd, ...details } = { ...payment, currency: payment.currency || row.currency };
      const saved = await tx.billingPayment.upsert({ where: { subscriptionId_reference: { subscriptionId: row.id, reference } },
        create: { subscriptionId: row.id, reference, ...details }, update: details, select: { id: true } });
      if (details.state === "paid" && details.amount > 0 && periodEnd) {
        await tx.billingInvoice.createMany({ skipDuplicates: true, data: {
          paymentId: saved.id, amount: details.amount, currency: details.currency,
          periodStart: periodStart && periodStart < periodEnd ? periodStart : null,
          periodEnd, issuedAt: details.occurredAt, sandbox: true,
        } });
      }
    }
  }

  async processOne() {
    const enabled = providerKey.options.filter((provider) => this.gateways.accepts(provider));
    if (!enabled.length) return false;
    const now = new Date();
    await this.db.billingEvent.updateMany({
      where: { provider: { in: enabled }, attempts: { gte: maxAttempts }, availableAt: { lte: now }, finishedAt: null },
      data: { finishedAt: now, category: "reconciliation_unavailable" },
    });
    const [event] = await this.db.$queryRaw<Array<Pick<BillingEvent, "provider" | "reference" | "attempts">>>`
      WITH next AS (
        SELECT provider, reference FROM billing_events
        WHERE finished_at IS NULL AND available_at <= now() AND attempts < ${maxAttempts}::int
          AND provider::text IN (${Prisma.join(enabled)})
        ORDER BY available_at, created_at, reference FOR UPDATE SKIP LOCKED LIMIT 1
      )
      UPDATE billing_events e SET attempts = e.attempts + 1, available_at = now() + interval '1 minute'
      FROM next WHERE e.provider = next.provider AND e.reference = next.reference
      RETURNING e.provider, e.reference, e.attempts`;
    if (!event) return false;
    const claim = { ...event, finishedAt: null };
    const item = await this.db.billingEvent.findFirst({ where: claim });
    if (!item) return true;
    try {
      const { externalId, checkoutId, fixture } = item;
      const snapshot = await this.gateways.snapshot(item.provider, {
        externalId: externalId ?? undefined, checkoutId: checkoutId ?? undefined,
        fixture: fixture as Parameters<BillingGateways["snapshot"]>[1]["fixture"],
      });
      if (snapshot) {
        await this.db.$transaction(async (tx) => {
          const claimed = await tx.billingEvent.updateMany({ where: claim, data: { category: null, finishedAt: new Date() } });
          if (!claimed.count) return;
          const refs: Prisma.BillingSubscriptionWhereInput[] = [];
          if (snapshot.localId) refs.push({ id: snapshot.localId });
          if (snapshot.externalId) refs.push({ externalId: snapshot.externalId });
          if (snapshot.checkoutId) refs.push({ checkoutId: snapshot.checkoutId });
          const rows = await tx.billingSubscription.findMany({ where: { provider: item.provider, OR: refs }, select: { id: true }, take: 2 });
          if (rows.length > 1) throw new Error("subscription_mismatch");
          if (!rows.length) return;
          await tx.$queryRaw`SELECT id FROM billing_subscriptions WHERE id = ${rows[0].id}::uuid FOR UPDATE`;
          const row = await tx.billingSubscription.findUnique({ where: { id: rows[0].id } });
          if (row) await this.apply(tx, row, snapshot);
        });
      } else {
        await this.db.billingEvent.updateMany({ where: claim, data: { finishedAt: new Date(), category: null } });
      }
    } catch (error) {
      const category = error instanceof Error && error.message === "subscription_mismatch" ? "subscription_mismatch" : "reconciliation_unavailable";
      await this.db.billingEvent.updateMany({ where: claim, data: {
        category, finishedAt: item.attempts >= maxAttempts ? new Date() : null,
        availableAt: new Date(Date.now() + Math.min(3600, 15 * 2 ** item.attempts) * 1000),
      } });
    }
    return true;
  }

  async cancel(userId: string, id: string) {
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM billing_subscriptions WHERE id = ${id}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
        const row = await tx.billingSubscription.findFirst({ where: { id, userId } });
        if (!row) throw new NotFoundException("Subscription not found.");
        if (terminal.includes(row.state)) return { accessEndsAt: row.paidThrough };
        if ((!row.externalId && !(row.provider === "stripe" && row.checkoutId)) || !this.gateways.accepts(row.provider)) {
          throw new ConflictException("This subscription is awaiting provider confirmation.");
        }
        await this.gateways.cancel(row);
        await tx.billingSubscription.update({ where: { id }, data: {
          state: "cancelled", checkoutUrl: null, observedAt: new Date(),
        } });
        return { accessEndsAt: row.paidThrough };
      }, { timeout: 8000 });
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof ConflictException) throw error;
      throw temporary();
    }
  }

  async adminList(query: unknown) {
    const { page } = validate(z.strictObject({ page: z.coerce.number().int().min(1).max(10_000).default(1) }), query);
    const [items, total, errors] = await this.db.$transaction([
      this.db.billingSubscription.findMany({ select: { ...publicSubscription, userId: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 20, take: 20 }),
      this.db.billingSubscription.count(),
      this.db.billingEvent.findMany({ where: { category: { not: null } },
        select: { provider: true, reference: true, attempts: true, category: true, createdAt: true, finishedAt: true },
        take: 20, orderBy: [{ createdAt: "desc" }, { reference: "desc" }] }),
    ]);
    return { page, total, items: items.map((row) => ({
      ...row, plan: row.paidThrough && row.paidThrough > new Date() ? "Premium" : "Free",
    })), errors };
  }

  async retry(actorId: string, path: string, reference: string) {
    const provider = validate(providerKey, path);
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(reference)) throw new BadRequestException("Invalid event reference.");
    await this.db.$transaction(async (tx) => {
      await lockPlatformAdmins(tx);
      await requirePlatformAdmin(tx, actorId);
      const result = await tx.billingEvent.updateMany({ where: { provider, reference, category: { not: null }, finishedAt: { not: null } },
        data: { attempts: 0, category: null, availableAt: new Date(), finishedAt: null } });
      if (!result.count) throw new ConflictException("Only failed reconciliation events can be retried.");
      await tx.operationsAudit.create({ data: {
        actorId, action: "billing_reconciliation_retry", target: provider, detail: { reference },
      } });
    });
  }
}
