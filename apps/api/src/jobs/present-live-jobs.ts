import { canActOnFreshness, freshListings, listingFreshness } from "./listing-freshness.js";
import type { Prisma } from "../generated/prisma/client.js";
import { showPracticeJobs, syntheticJobSource, withLiveSourceKind } from "./job-source-kind.js";
import { utcDay } from "../placement/access.js";

export function liveAlternates(now = new Date()) {
  return {
    where: { status: "published" as const, cellId: null, applicationUrl: { not: null },
      ...(!showPracticeJobs() && { provider: { not: syntheticJobSource } }),
      AND: [freshListings(now)], OR: [{ closingDate: null }, { closingDate: { gte: utcDay(now) } }] },
    select: { provider: true, applicationUrl: true, lastCheckedAt: true }, orderBy: { id: "asc" as const }, take: 10,
  };
}

type Source = { provider: string | null };
type JobSource = Source & { cell: unknown; lastCheckedAt: Date | null; applicationUrl: string | null; alternates?: Source[] };

export async function presentLiveJobs<T extends JobSource>(db: Prisma.TransactionClient, jobs: T[], now = new Date()) {
  const companyIds = [...new Set(jobs.flatMap((job) => [job, ...(job.alternates ?? [])])
    .flatMap(({ provider }) => {
      const id = /^company:([0-9a-f-]{36})$/i.exec(provider ?? "")?.[1];
      return id ? [id] : [];
    }))];
  const companies = companyIds.length ? await db.jobSourceCompany.findMany({
    where: { id: { in: companyIds } }, select: { id: true, provider: true },
  }) : [];
  const kinds = new Map(companies.map(({ id, provider }) => [`company:${id}`, provider]));
  return jobs.map((job) => {
    const freshness = listingFreshness(job, now);
    const actionable = canActOnFreshness(freshness);
    return {
      ...withLiveSourceKind(job), freshness,
      applicationUrl: actionable ? job.applicationUrl : null,
      providerKind: job.provider ? kinds.get(job.provider) ?? null : null,
      alternates: job.alternates?.map((alternate) => ({
        ...alternate, providerKind: alternate.provider ? kinds.get(alternate.provider) ?? null : null,
      })),
    };
  });
}
