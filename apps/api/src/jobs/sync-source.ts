import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { utcDay } from "../placement/access.js";
import { auditSyncFailure, emptySyncCounts } from "./sync-observability.js";
import { campusJobInput } from "./job-input.js";
import type { JobSourceAdapter, SourceBatch } from "./source-adapter.js";

export class SourceUnavailable extends Error {
  constructor(readonly retryAfterMs = 0) { super("Job source temporarily unavailable"); }
}

const identifier = z.string().trim().min(1).max(200).refine((value) => !/\p{Cc}/u.test(value));
const sourceName = identifier.pipe(z.string().max(120));

export function massCloseLimits(env = process.env) {
  const ratio = Number(env.JOB_MASS_CLOSE_RATIO);
  const minOpen = Number(env.JOB_MASS_CLOSE_MIN_OPEN);
  return {
    ratio: ratio >= 0.1 && ratio <= 1 ? ratio : 0.5,
    minOpen: Number.isSafeInteger(minOpen) && minOpen > 0 ? minOpen : 10,
  };
}

async function checkPage(adapter: JobSourceAdapter, cursor: string | undefined, deadline: AbortSignal, pageTimeoutMs: number, retryWaitCapMs: number): Promise<SourceBatch> {
  for (let attempt = 0; ; attempt++) {
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(pageTimeoutMs)]);
    try {
      signal.throwIfAborted();
      return await new Promise<SourceBatch>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        Promise.resolve().then(() => adapter.check(signal, cursor)).then(resolve, reject)
          .finally(() => signal.removeEventListener("abort", abort));
      });
    } catch (error) {
      if (attempt >= 2 || (!(error instanceof SourceUnavailable) && !signal.aborted)) throw error;
      const wait = error instanceof SourceUnavailable ? error.retryAfterMs : 0;
      if (!Number.isFinite(wait) || wait > retryWaitCapMs) throw error;
      await delay(Math.max(100 * (attempt + 1), wait), undefined, { signal: deadline });
    }
  }
}

export async function syncJobSource(db: PrismaClient, adapter: JobSourceAdapter, now = new Date(),
  options: { minimumIntervalMs?: number; collectCounts?: boolean; force?: boolean; collectChanges?: boolean } = {}) {
  const provider = sourceName.parse(adapter.source);
  const pageTimeoutMs = adapter.pageTimeoutMs ?? 2_000;
  const syncDeadlineMs = adapter.syncDeadlineMs ?? 15_000;
  const retryWaitCapMs = adapter.pageTimeoutMs === undefined ? 2_000 : Math.min(30_000, pageTimeoutMs * 2);
  // Keep the transaction-scoped advisory lock through fetching and persistence.
  const transactionTimeoutMs = syncDeadlineMs + 30_000;
  return db.$transaction(async (tx) => {
    const [lock] = await tx.$queryRaw<{ locked: boolean }[]>
      `SELECT pg_try_advisory_xact_lock(hashtextextended(${`job-source:${provider}`}, 0)) AS locked`;
    if (!lock?.locked) return { outcome: "busy", checked: 0, errors: [] };

    const counts = emptySyncCounts();
    const companyId = /^company:([0-9a-f-]{36})$/i.exec(provider)?.[1];
    if (options.minimumIntervalMs) {
      const latest = await tx.jobSyncRun.findFirst({
        where: { provider, outcome: { not: "skipped" } }, orderBy: { completedAt: "desc" }, select: { completedAt: true },
      });
      const lastCompany = options.collectCounts && companyId ? await tx.jobSourceCompany.findUnique({
        where: { id: companyId }, select: { lastSyncAt: true },
      }) : null;
      const previous = Math.max(latest?.completedAt.getTime() ?? 0, lastCompany?.lastSyncAt?.getTime() ?? 0);
      if (previous > now.getTime() - options.minimumIntervalMs) {
        const skipped = { outcome: "skipped", checked: 0, errors: [] };
        if (options.collectCounts) {
          await tx.jobSyncRun.create({ data: { provider, ...skipped, completedAt: new Date() } });
        }
        return skipped;
      }
    }

    const errors = new Set<string>();
    const seenCursors = new Set<string>();
    const listings = new Map<string, { status: "open" | "closed"; job: z.output<typeof campusJobInput> | null }>();
    let cursor: string | undefined;
    const deadline = AbortSignal.timeout(syncDeadlineMs);

    for (let page = 0; page < 20; page++) {
      let batch: SourceBatch;
      try { batch = await checkPage(adapter, cursor, deadline, pageTimeoutMs, retryWaitCapMs); }
      catch (error) {
        errors.add(error instanceof SourceUnavailable ? "source_unavailable" : "request_failed");
        break;
      }
      if (!batch || !Array.isArray(batch.listings) || !Array.isArray(batch.errors) ||
          typeof batch.complete !== "boolean" || (batch.nextCursor !== undefined && typeof batch.nextCursor !== "string")) {
        errors.add("invalid_page");
        break;
      }
      if (!batch.complete || batch.errors.length) errors.add("partial_page");
      if (batch.listings.length > 100) { errors.add("page_limit"); break; }
      for (const listing of batch.listings) {
        const id = identifier.safeParse(listing?.externalId);
        if (id.success && listing.status === "closed" && listing.listing === undefined) {
          listings.set(id.data, { status: "closed", job: listings.get(id.data)?.job ?? null });
          continue;
        }
        const job = campusJobInput.safeParse(listing?.listing);
        if (!id.success || !job.success || !["open", "closed"].includes(listing.status)) {
          errors.add("invalid_listing");
          continue;
        }
        const previous = listings.get(id.data);
        if (previous?.status === "closed") continue;
        listings.set(id.data, { status: listing.status, job: job.data });
      }
      if (batch.nextCursor === undefined) break;
      if (seenCursors.has(batch.nextCursor) || page === 19) { errors.add("pagination_limit"); break; }
      seenCursors.add(batch.nextCursor);
      cursor = batch.nextCursor;
    }

    if (companyId) {
      const [company] = await tx.$queryRaw<{ enabled: boolean; slug: string }[]>
        `SELECT enabled, slug FROM job_source_companies WHERE id = ${companyId}::uuid FOR UPDATE`;
      if (!company?.enabled || (adapter.registrySlug !== undefined && adapter.registrySlug !== company.slug)) return { outcome: "disabled", checked: 0, errors: [] };
    }

    const today = utcDay(now);
    const publishedWhere = { provider, status: "published" as const };
    const missingWhere = { ...publishedWhere, externalId: { notIn: [...listings.keys()] } };
    if (adapter.closeMissing && errors.size === 0 && !options.force) {
      const { ratio, minOpen } = massCloseLimits();
      const published = await tx.campusJob.count({ where: publishedWhere });
      if (published >= minOpen) {
        const missing = await tx.campusJob.count({
          where: { ...missingWhere, OR: [{ closingDate: null }, { closingDate: { gte: today } }] },
        });
        if (missing / published > ratio) errors.add("mass_close_blocked");
      }
    }

    const publishedIds: string[] = [];
    const openedIds: string[] = [];
    for (const [externalId, { status, job }] of listings) {
      if (!job) {
        const closed = await tx.campusJob.updateMany({
          where: { provider, externalId, ...(options.collectCounts ? { status: "published" as const } : {}) }, data: { status: "closed", lastCheckedAt: now },
        });
        if (options.collectCounts) counts.closed += closed.count;
        continue;
      }
      const fields = { ...job, workMode: job.workMode ?? null, employmentType: job.employmentType ?? null,
        postingDate: job.postingDate ?? null, closingDate: job.closingDate ?? null,
        applicationUrl: job.applicationUrl ?? null, lastCheckedAt: now,
        status: status === "closed" || (job.closingDate && job.closingDate < today) ? "closed" as const : "published" as const };
      const previous = options.collectCounts || options.collectChanges ? await tx.campusJob.findUnique({
          where: { provider_externalId: { provider, externalId } }, select: { status: true },
      }) : null;
      if (options.collectCounts) {
        if (fields.status === "published") counts[previous?.status === "published" ? "updated" : "opened"]++;
        else if (previous?.status === "published") counts.closed++;
      }
      const saved = await tx.campusJob.upsert({
        where: { provider_externalId: { provider, externalId } },
        create: { provider, externalId, ...fields }, update: fields,
      });
      if (options.collectChanges && fields.status === "published") {
        publishedIds.push(saved.id);
        if (previous?.status !== "published") openedIds.push(saved.id);
      }
    }
    const expired = await tx.campusJob.updateMany({
      where: { provider, status: "published", closingDate: { lt: today } }, data: { status: "closed" },
    });

    if (options.collectCounts) counts.closed += expired.count;
    if (adapter.closeMissing && errors.size === 0) {
      const missing = await tx.campusJob.updateMany({
        where: missingWhere,
        data: { status: "closed", lastCheckedAt: now },
      });
      if (options.collectCounts) counts.closed += missing.count;
    }

    const outcome = errors.size === 0 ? "complete" :
      listings.size || (adapter.closeMissing && (errors.has("pagination_limit") || errors.has("mass_close_blocked"))) ? "partial" : "failed";
    const completedAt = options.collectCounts ? new Date() : now;
    const result = { outcome, checked: listings.size, errors: [...errors], ...(options.collectCounts ? counts : {}) };
    await tx.jobSyncRun.create({ data: { provider, ...result, completedAt } });
    if (companyId) {
      await tx.jobSourceCompany.update({ where: { id: companyId }, data: { lastSyncStatus: outcome, lastSyncAt: completedAt } });
    }
    if (options.collectCounts && outcome === "failed") await auditSyncFailure(tx, provider);
    return { ...result, ...(options.collectChanges && { publishedIds, openedIds }) };
  }, { timeout: transactionTimeoutMs });
}
