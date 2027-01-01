import { sendMonitoring } from "../error-monitor.js";
import { completeJobSync, type SyncChanges } from "./after-sync.js";
import { reconcileProviderDuplicates } from "./provider-deduplication.js";
import { pruneClosedProviderJobs } from "./closed-job-retention.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { adzunaAdapter } from "./providers/adzuna.js";
import { careerPageAdapter } from "./providers/career-page.js";
import { companyBoardAdapter } from "./providers/public-boards.js";
import type { JobSourceAdapter } from "./source-adapter.js";
import { auditSyncFailure, emptySyncCounts } from "./sync-observability.js";
import { syncJobSource } from "./sync-source.js";

export function minimumSyncIntervalMs(env = process.env) {
  const minutes = Number(env.JOB_SYNC_MIN_INTERVAL_MINUTES);
  return (Number.isSafeInteger(minutes) && minutes > 0 ? Math.max(15, Math.min(minutes, 525_600)) : 360) * 60_000;
}

export async function runConfiguredJobSource(db: PrismaClient, source: string, makeAdapter: () => JobSourceAdapter | null,
  minimumIntervalMs: number, log = console.log, force = false, changes?: SyncChanges) {
  const started = performance.now();
  const durationMs = () => Math.round(performance.now() - started);
  try {
    const adapter = makeAdapter();
    const result = adapter ? await syncJobSource(db, { ...adapter, closeMissing: true }, new Date(), {
      minimumIntervalMs, collectCounts: true, collectChanges: Boolean(changes), force,
    }) : { outcome: "skipped", checked: 0, errors: [] };
    const outcome = ["busy", "disabled"].includes(result.outcome) ? "skipped" : result.outcome;
    const { publishedIds, openedIds, ...summary } = result as typeof result & Partial<SyncChanges>;
    if (changes) {
      changes.publishedIds.push(...(publishedIds ?? []));
      changes.openedIds.push(...(openedIds ?? []));
    }
    log(JSON.stringify({ event: "job_sync", ...emptySyncCounts(), ...summary,
      errors: summary.errors?.length ?? 0, source, outcome, durationMs: durationMs() }));
    if (result.outcome === "failed" || result.outcome === "partial") {
      await sendMonitoring({ service: "resumepilot-api", event: "job_sync_failure", outcome, durationMs: durationMs() });
    }
    return result.outcome === "failed" || result.outcome === "partial";
  } catch {
    try {
      await db.$transaction(async (tx) => {
        const [lock] = await tx.$queryRaw<{ locked: boolean }[]>
          `SELECT pg_try_advisory_xact_lock(hashtextextended(${`job-source:${source}`}, 0)) AS locked`;
        if (!lock?.locked) return;
        await tx.jobSyncRun.create({ data: { provider: source, outcome: "failed", checked: 0, errors: ["sync_failed"] } });
        await auditSyncFailure(tx, source);
      });
    } catch { /* A database outage cannot be written to that database. */ }
    log(JSON.stringify({ event: "job_sync", source, outcome: "failed", checked: 0, errors: 1,
      ...emptySyncCounts(), durationMs: durationMs() }));
    await sendMonitoring({ service: "resumepilot-api", event: "job_sync_failure", outcome: "failed", durationMs: durationMs() });
    return true;
  }
}

function syncDisabled(log = console.log) {
  log(JSON.stringify({ event: "job_sync", source: "scheduler", outcome: "skipped", reason: "sources_disabled" }));
}

export async function runAllSyncs(db: PrismaClient, env = process.env, log = console.log) {
  let failed = false;
  const changes: SyncChanges = { publishedIds: [], openedIds: [] };
  const minimumIntervalMs = minimumSyncIntervalMs(env);
  async function run(source: string, adapter: () => JobSourceAdapter | null) {
    if (await runConfiguredJobSource(db, source, adapter, minimumIntervalMs, log, false, changes)) failed = true;
  }

  const adzuna = adzunaAdapter(env);
  if (adzuna) await run(adzuna.source, () => adzuna);
  else if (env.ENABLE_ADZUNA_SYNC === "true") {
    log(JSON.stringify({ event: "job_sync", source: "Adzuna", outcome: "skipped", reason: "not_configured" }));
  }
  if (env.ENABLE_COMPANY_BOARD_SYNC !== "true" && env.ENABLE_CAREER_PAGE_SYNC !== "true") {
    if (!adzuna && env.ENABLE_ADZUNA_SYNC !== "true") {
      syncDisabled(log);
    }
    if (adzuna) {
      await reconcileProviderDuplicates(db);
      await completeJobSync(db, changes, env);
      await pruneClosedProviderJobs(db, new Date(), env);
    }
    return failed;
  }

  const companies = await db.jobSourceCompany.findMany({ where: { enabled: true }, orderBy: { id: "asc" } });
  if (!companies.length && !adzuna) {
    log(JSON.stringify({ event: "job_sync", source: "scheduler", outcome: "skipped", reason: "no_enabled_boards" }));
    return failed;
  }
  for (const company of companies.filter(({ provider }) => provider !== "career_page")) {
    await run(`company:${company.id}`, () => companyBoardAdapter(company, undefined, env));
  }
  for (const company of companies.filter(({ provider }) => provider === "career_page")) {
    await run(`company:${company.id}`, () => careerPageAdapter(company, env));
  }
  await reconcileProviderDuplicates(db);
  await completeJobSync(db, changes, env);
  await pruneClosedProviderJobs(db, new Date(), env);
  return failed;
}

if (import.meta.main && !["ENABLE_ADZUNA_SYNC", "ENABLE_COMPANY_BOARD_SYNC", "ENABLE_CAREER_PAGE_SYNC"]
  .some((key) => process.env[key] === "true")) {
  syncDisabled();
} else if (import.meta.main) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    if (await runAllSyncs(db)) process.exitCode = 1;
  } catch {
    console.error(JSON.stringify({ event: "job_sync", source: "scheduler", outcome: "failed", checked: 0, errors: 1 }));
    await sendMonitoring({ service: "resumepilot-api", event: "job_sync_failure", outcome: "failed", stage: "scheduler" });
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
