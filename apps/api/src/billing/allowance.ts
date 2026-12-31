import { productionBillingVisibility } from "./production-billing.js";
import { HttpException, Inject, Injectable } from "@nestjs/common";
import { API_ENVIRONMENT, type Environment } from "../config/environment.js";
import { DatabaseService } from "../database/database.module.js";
import type { Prisma } from "../generated/prisma/client.js";

export function billingMonth(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return { month: new Date(Date.UTC(year, month, 1)), resetsAt: new Date(Date.UTC(year, month + 1, 1)) };
}

@Injectable()
export class Allowance {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly env: Environment) {}

  private async plan(tx: Prisma.TransactionClient, userId: string, now: Date) {
    const active = await tx.billingSubscription.findFirst({
      where: { userId, paidThrough: { gt: now }, ...productionBillingVisibility(this.env.NODE_ENV === "production"),
        ...(this.env.BILLING_MODE !== "fake" && { provider: { not: "fake" } }) }, select: { paidThrough: true },
    });
    return active ? { plan: "Premium", limit: this.env.AI_PREMIUM_MONTHLY } :
      { plan: "Free", limit: this.env.AI_FREE_MONTHLY };
  }

  async status(userId: string) {
    const now = new Date();
    const { month, resetsAt } = billingMonth(now);
    const [plan, usage] = await Promise.all([
      this.plan(this.db, userId, now), this.db.aiAllowance.findUnique({ where: { userId_month: { userId, month } } }),
    ]);
    return { ...plan, remaining: Math.max(0, plan.limit - (usage?.used ?? 0)), resetsAt };
  }

  async reserve(userId: string, tx: Prisma.TransactionClient = this.db) {
    const now = new Date();
    const { month, resetsAt } = billingMonth(now);
    const { limit } = await this.plan(tx, userId, now);
    const rows = await tx.$executeRaw`
      INSERT INTO ai_allowances (user_id, month, used)
      SELECT ${userId}::uuid, ${month.toISOString().slice(0, 10)}::date, 1 WHERE ${limit}::int > 0
      ON CONFLICT (user_id, month) DO UPDATE SET used = ai_allowances.used + 1
      WHERE ai_allowances.used < ${limit}::int`;
    if (!rows) throw new HttpException({
      message: "Your monthly AI allowance is used up. Open Settings for your reset date and plan options.",
      code: "ai_allowance_exhausted", resetsAt,
    }, 429);
  }
}
