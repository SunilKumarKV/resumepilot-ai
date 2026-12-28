import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { careerPageAdapter } from "./providers/career-page.js";
import { adzunaAdapter } from "./providers/adzuna.js";
import { companyBoardAdapter } from "./providers/public-boards.js";
import { completeJobSync, type SyncChanges } from "./after-sync.js";
import { reconcileProviderDuplicates } from "./provider-deduplication.js";
import { sendMonitoring } from "../error-monitor.js";
import type { JobSourceAdapter } from "./source-adapter.js";
import { syncJobSource } from "./sync-source.js";

const adzuna = adzunaAdapter();
if (process.env.ENABLE_COMPANY_BOARD_SYNC === "true" || process.env.ENABLE_CAREER_PAGE_SYNC === "true" || adzuna) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const changes: SyncChanges = { publishedIds: [], openedIds: [] };
  async function sync(adapter: JobSourceAdapter) {
    const started = performance.now();
    const result = await syncJobSource(db, adapter, new Date(), { collectCounts: true, collectChanges: true });
    const { publishedIds, openedIds, ...summary } = result as typeof result & Partial<SyncChanges>;
    changes.publishedIds.push(...(publishedIds ?? []));
    changes.openedIds.push(...(openedIds ?? []));
    const durationMs = Math.round(performance.now() - started);
    console.log(JSON.stringify({ event: "job_sync", source: adapter.source, ...summary, errors: summary.errors.length, durationMs }));
    if (summary.outcome === "failed" || summary.outcome === "partial") {
      await sendMonitoring({ service: "resumepilot-api", event: "job_sync_failure", outcome: summary.outcome, durationMs });
    }
    return result;
  }
  try {
    if (adzuna) {
      const result = await sync(adzuna);
      if (result.outcome !== "complete") process.exitCode = 1;
    }
    for (const company of await db.jobSourceCompany.findMany({ where: { enabled: true }, orderBy: { id: "asc" } })) {
      const adapter = company.provider === "career_page" ? careerPageAdapter(company) : companyBoardAdapter(company);
      if (!adapter) continue;
      const result = await sync(adapter);
      if (result.outcome === "failed" || result.outcome === "partial") process.exitCode = 1;
    }
    if (changes.publishedIds.length) {
      await reconcileProviderDuplicates(db);
      await completeJobSync(db, changes);
    }
  } catch {
    console.error(JSON.stringify({ event: "job_sync", outcome: "failed", errors: 1 }));
    await sendMonitoring({ service: "resumepilot-api", event: "job_sync_failure", outcome: "failed", stage: "manual" });
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
