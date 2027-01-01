import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { lockPlatformAdmins, preventLastAdminRemoval } from "../accounts/platform-access.js";
import { validate } from "../accounts/validation.js";
import { analysisWorkerHealth } from "../analysis/worker-health.js";
import { fakeModel, prompts, selectedModel, type AiTask } from "../analysis/prompt-registry.js";
import { API_ENVIRONMENT, type Environment } from "../config/environment.js";
import { DatabaseService } from "../database/database.module.js";
import type { Prisma } from "../generated/prisma/client.js";

const day = 86_400_000;
const date = (value: Date) => value.toISOString().slice(0, 10);
const pageSchema = z.strictObject({ page: z.coerce.number().int().min(1).max(10_000).default(1) });
const pageSize = 20;
const feedbackStates = z.enum(["open", "inReview", "resolved"]);
const flagKeys = z.enum(["candidateFeedback"]);
const accountChange = z.strictObject({
  suspended: z.boolean(), reason: z.enum(["policy_violation", "security_review", "resolved_review", "administrative_correction"]),
});
const accountFields = { id: true, email: true, createdAt: true, emailVerifiedAt: true,
  suspendedAt: true, platformAdmin: true } as const;
const safeFailures = new Set(["provider_timeout", "invalid_response", "provider_error", "provider_changed",
  "unusable_text", "source_changed", "worker_interrupted"]);
const rangeSchema = z.strictObject({ from: z.iso.date().optional(), to: z.iso.date().optional(),
  task: z.enum(["all", ...Object.keys(prompts) as AiTask[]]).default("all"),
}).superRefine(({ from, to }, ctx) => {
  const end = Date.parse(to ?? date(new Date()));
  const start = Date.parse(from ?? date(new Date(end - 6 * day)));
  if (end < start || end - start >= 90 * day || end > Date.parse(date(new Date()))) {
    ctx.addIssue({ code: "custom", path: ["to"], message: "Choose up to 90 days ending on or before today." });
  }
});

export async function requirePlatformAdmin(db: Prisma.TransactionClient, id: string) {
  if (!await db.user.findFirst({ where: { id, suspendedAt: null, platformAdmin: true }, select: { id: true } })) {
    throw new ForbiddenException("Platform administrator access is required.");
  }
}

@Injectable()
export class Operations {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly env: Environment) {}

  private async change<T>(actorId: string, operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await lockPlatformAdmins(tx);
      await requirePlatformAdmin(tx, actorId);
      return operation(tx);
    });
  }

  async accounts(query: unknown) {
    const { page } = validate(pageSchema, query);
    const [items, total] = await this.db.$transaction([
      this.db.user.findMany({ select: accountFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize, take: pageSize }),
      this.db.user.count(),
    ]);
    return { items, page, pageSize, total };
  }

  async accountStatus(actorId: string, id: string, body: unknown) {
    const { suspended, reason } = validate(accountChange, body);
    return this.change(actorId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id }, select: accountFields });
      if (!user) throw new NotFoundException("Account not found.");
      if (Boolean(user.suspendedAt) === suspended) return user;
      if (suspended) {
        await preventLastAdminRemoval(tx, id);
      }
      const updated = await tx.user.update({
        where: { id }, data: { suspendedAt: suspended ? new Date() : null }, select: accountFields,
      });
      if (suspended) await tx.session.deleteMany({ where: { userId: id } });
      await tx.operationsAudit.create({
        data: { actorId, target: id, action: suspended ? "account_suspended" : "account_reinstated", detail: { reason } },
      });
      return updated;
    });
  }

  async submitFeedback(userId: string, body: unknown) {
    const { content } = validate(z.strictObject({ content: z.string().trim().min(5).max(2000)
      .refine((value) => !value.includes("\0"), "Remove unsupported characters.") }), body);
    await this.db.$transaction(async (tx) => {
      await lockPlatformAdmins(tx);
      const flag = await tx.operationsFlag.findUnique({ where: { key: "candidateFeedback" } });
      if (flag?.enabled === false) throw new ConflictException("Feedback intake is paused. Try again later.");
      await tx.candidateFeedback.create({ data: { content, userId } });
    });
  }

  async feedback(query: unknown) {
    const { page, state } = validate(pageSchema.extend({ state: feedbackStates.optional() }), query);
    const where = { state };
    const [items, total] = await this.db.$transaction([
      this.db.candidateFeedback.findMany({ where, select: { id: true, content: true, state: true, createdAt: true, updatedAt: true },
        skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
      this.db.candidateFeedback.count({ where }),
    ]);
    return { items, page, pageSize, total };
  }

  async feedbackStatus(actorId: string, id: string, body: unknown) {
    const { state } = validate(z.strictObject({ state: feedbackStates }), body);
    await this.change(actorId, async (tx) => {
      const item = await tx.candidateFeedback.findUnique({ where: { id }, select: { state: true } });
      if (!item) throw new NotFoundException("Feedback not found.");
      if (item.state === state) return;
      await tx.candidateFeedback.update({ where: { id }, data: { state } });
      await tx.operationsAudit.create({ data: {
        actorId, target: id, action: "feedback_state_changed", detail: { from: item.state, to: state },
      } });
    });
  }

  async configuration() {
    const saved = await this.db.operationsFlag.findMany({ where: { key: { in: flagKeys.options } } });
    return {
      flags: flagKeys.options.map((key) => {
        const flag = saved.find((item) => item.key === key);
        return { key, enabled: flag?.enabled ?? true, updatedAt: flag?.updatedAt ?? null };
      }),
      prompts: (Object.keys(prompts) as AiTask[]).map((task) => ({
        task, version: prompts[task].version,
        model: this.env.AI_PROVIDER === "disabled" ? null : this.env.AI_PROVIDER === "fake" ? fakeModel :
          selectedModel(task, this.env.GEMINI_MODEL, this.env.GEMINI_TASK_MODELS),
      })),
    };
  }

  async setFlag(actorId: string, name: string, body: unknown) {
    const key = validate(flagKeys, name);
    const { enabled } = validate(z.strictObject({ enabled: z.boolean() }), body);
    await this.change(actorId, async (tx) => {
      const prior = await tx.operationsFlag.findUnique({ where: { key } });
      const before = prior?.enabled ?? true;
      if (before === enabled) return;
      await tx.operationsFlag.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });
      await tx.operationsAudit.create({ data: {
        actorId, target: key, action: "feature_flag_changed", detail: { from: before, to: enabled },
      } });
    });
  }

  async audit(query: unknown) {
    const { page } = validate(pageSchema, query);
    const [items, total] = await this.db.$transaction([
      this.db.operationsAudit.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize, take: pageSize }),
      this.db.operationsAudit.count(),
    ]);
    return { items, page, pageSize, total };
  }

  async metrics(query: unknown) {
    const filter = validate(rangeSchema, query);
    const asOf = new Date();
    const to = filter.to ?? date(asOf);
    const from = filter.from ?? date(new Date(Date.parse(to) - 6 * day));
    const gte = new Date(from);
    const lt = new Date(Date.parse(to) + day);
    const createdAt = { gte, lt };
    const task = filter.task;
    const attemptWhere = { createdAt, ...(task === "all" ? {} : { task }) };
    const [jobs, currentQueue, attemptTotals, unknownUsage, unknownCost, requestTotals, failures,
      resumes, reports, applications, signups, evaluations] = await this.db.$transaction([
      this.db.resumeAnalysisJob.groupBy({ by: ["state", "reused"], orderBy: [{ state: "asc" }, { reused: "asc" }], where: { createdAt }, _count: { _all: true } }),
      this.db.resumeAnalysisJob.groupBy({ by: ["state"], orderBy: { state: "asc" }, where: { state: { in: ["queued", "running"] } }, _count: { _all: true } }),
      this.db.aiProviderAttempt.aggregate({
        where: attemptWhere, _count: { _all: true, durationMs: true }, _avg: { durationMs: true },
        _sum: { totalTokens: true, estimatedUsd: true, unsupported: true },
      }),
      this.db.aiProviderAttempt.count({ where: { ...attemptWhere, totalTokens: null } }),
      this.db.aiProviderAttempt.count({ where: { ...attemptWhere, estimatedUsd: null } }),
      this.db.apiRequestHour.aggregate({ where: { hour: createdAt },
        _sum: { requests: true, clientErrors: true, serverErrors: true } }),
      this.db.resumeAnalysisJob.findMany({ where: { state: "failed", finishedAt: createdAt },
        select: { id: true, attempts: true, failure: true, finishedAt: true },
        orderBy: [{ finishedAt: "desc" }, { id: "desc" }], take: 20 }),
      this.db.resume.count({ where: { createdAt } }),
      this.db.savedAnalysis.count({ where: { createdAt } }),
      this.db.application.count({ where: { createdAt } }),
      this.db.user.count({ where: { createdAt } }),
      this.db.aiEvaluationRun.findMany({ where: { createdAt, ...(task === "all" ? {} : { task }) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20 }),
    ], { isolationLevel: "RepeatableRead" });
    const request = task === "all" ? requestTotals._sum : null;
    const requests = request?.requests == null ? null : Number(request.requests);
    const serverErrors = Number(request?.serverErrors ?? 0);
    return {
      asOf, from, to, task, jobs, currentQueue,
      ai: { calls: attemptTotals._count._all, measuredLatencyCalls: attemptTotals._count.durationMs,
        meanMs: attemptTotals._avg.durationMs, knownTokens: attemptTotals._sum.totalTokens, unknownUsage,
        knownUsd: attemptTotals._sum.estimatedUsd?.toString() ?? null, unknownCost,
        unsupported: attemptTotals._sum.unsupported },
      api: requests === null ? null : { requests, serverErrors, clientErrors: Number(request?.clientErrors ?? 0),
        serverErrorRate: requests ? serverErrors / requests : null },
      failures: failures.map(({ failure, ...item }) => ({
        ...item, task: "resume analysis", category: failure && safeFailures.has(failure) ? failure : "unknown",
      })),
      activity: task === "all" ? { resumes, reports, applications, signups } : null,
      evaluations,
    };
  }

  async health() {
    const observedAt = new Date();
    try {
      await this.db.checkReadiness();
      const worker = await analysisWorkerHealth(this.db, observedAt).catch(() => null);
      return { api: "ok", database: "ready", observedAt, worker };
    } catch {
      return { api: "ok", database: "unavailable", observedAt, worker: null };
    }
  }
}
