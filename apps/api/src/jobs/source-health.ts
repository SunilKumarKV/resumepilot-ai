import type { Prisma } from "../generated/prisma/client.js";
import { freshnessCutoff } from "./listing-freshness.js";
import { adzunaAdapter } from "./providers/adzuna.js";
import { careerPageAdapter } from "./providers/career-page.js";
import { companyBoardAdapter } from "./providers/public-boards.js";

export async function configuredJobSources(db: Prisma.TransactionClient) {
  const adzuna = adzunaAdapter();
  const country = process.env.ADZUNA_COUNTRY;
  const adzunaSource = country && /^[a-z]{2}$/.test(country) ? `Adzuna:${country}` : "Adzuna";
  const companies = await db.jobSourceCompany.findMany({ orderBy: [{ displayName: "asc" }, { id: "asc" }] });
  return [
    { source: adzuna?.source ?? adzunaSource, label: "Adzuna", enabled: !!adzuna, adapter: () => adzuna },
    ...companies.map((company) => ({
      source: `company:${company.id}`, label: company.displayName,
      enabled: company.enabled && !!company.permissionBasis && !!company.permissionNote.trim() &&
        (company.provider !== "career_page" || Boolean(process.env.PUBLIC_SITE_URL)) &&
        process.env[company.provider === "career_page" ? "ENABLE_CAREER_PAGE_SYNC" : "ENABLE_COMPANY_BOARD_SYNC"] === "true",
      adapter: () => company.provider === "career_page" ? careerPageAdapter(company) : companyBoardAdapter(company),
    })),
  ];
}

export async function enabledJobSourceHealth(
  db: Prisma.TransactionClient,
  sources: Awaited<ReturnType<typeof configuredJobSources>>,
  now = new Date(),
) {
  const cutoff = freshnessCutoff(now);
  const orderBy = [{ completedAt: "desc" as const }, { id: "desc" as const }];
  return Promise.all(sources.filter(({ enabled }) => enabled).map(async ({ source, label }) => {
    const [last, success] = await Promise.all([
      db.jobSyncRun.findFirst({
        where: { provider: source, outcome: { in: ["complete", "partial", "failed"] } },
        orderBy, select: { outcome: true, completedAt: true },
      }),
      db.jobSyncRun.findFirst({
        where: { provider: source, outcome: "complete" },
        orderBy, select: { completedAt: true },
      }),
    ]);
    const state = !last ? "never_synced"
      : last.outcome !== "complete" || !success ? "unavailable"
      : success.completedAt < cutoff ? "delayed" : "current";
    return { source, label, state, lastAttemptAt: last?.completedAt ?? null,
      lastSuccessfulSyncAt: success?.completedAt ?? null, outcome: last?.outcome ?? null };
  }));
}
