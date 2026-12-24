import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { utcDay } from "../placement/access.js";
import { campusJobInput } from "./job-input.js";
import type { JobSourceAdapter, SourceBatch } from "./source-adapter.js";

export class SourceUnavailable extends Error {
  constructor(readonly retryAfterMs = 0) { super("Job source temporarily unavailable"); }
}

const identifier = z.string().trim().min(1).max(200).refine((value) => !/\p{Cc}/u.test(value));
const sourceName = identifier.pipe(z.string().max(120));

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
  options: { minimumIntervalMs?: number } = {}) {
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

    if (options.minimumIntervalMs) {
      const latest = await tx.jobSyncRun.findFirst({
        where: { provider }, orderBy: { completedAt: "desc" }, select: { completedAt: true },
      });
      if (latest && latest.completedAt.getTime() > now.getTime() - options.minimumIntervalMs) {
        return { outcome: "skipped", checked: 0, errors: [] };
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

    const companyId = /^company:([0-9a-f-]{36})$/i.exec(provider)?.[1];
    if (companyId) {
      const [company] = await tx.$queryRaw<{ enabled: boolean; slug: string }[]>
        `SELECT enabled, slug FROM job_source_companies WHERE id = ${companyId}::uuid FOR UPDATE`;
      if (!company?.enabled || (adapter.registrySlug !== undefined && adapter.registrySlug !== company.slug)) return { outcome: "disabled", checked: 0, errors: [] };
    }

    const today = utcDay(now);
    for (const [externalId, { status, job }] of listings) {
      if (!job) {
        await tx.campusJob.updateMany({
          where: { provider, externalId }, data: { status: "closed", lastCheckedAt: now },
        });
        continue;
      }
      const fields = { ...job, workMode: job.workMode ?? null, employmentType: job.employmentType ?? null,
        postingDate: job.postingDate ?? null, closingDate: job.closingDate ?? null,
        applicationUrl: job.applicationUrl ?? null, lastCheckedAt: now,
        status: status === "closed" || (job.closingDate && job.closingDate < today) ? "closed" as const : "published" as const };
      await tx.campusJob.upsert({
        where: { provider_externalId: { provider, externalId } },
        create: { provider, externalId, ...fields }, update: fields,
      });
    }
    await tx.campusJob.updateMany({
      where: { provider, status: "published", closingDate: { lt: today } }, data: { status: "closed" },
    });

    if (adapter.closeMissing && errors.size === 0) {
      await tx.campusJob.updateMany({
        where: { provider, status: "published", externalId: { notIn: [...listings.keys()] } },
        data: { status: "closed", lastCheckedAt: now },
      });
    }

    const outcome = errors.size === 0 ? "complete" : listings.size ? "partial" : "failed";
    const result = { outcome, checked: listings.size, errors: [...errors] };
    await tx.jobSyncRun.create({ data: { provider, ...result, completedAt: now } });
    if (companyId) {
      await tx.jobSourceCompany.update({ where: { id: companyId }, data: { lastSyncStatus: outcome, lastSyncAt: now } });
    }
    return result;
  }, { timeout: transactionTimeoutMs });
}
