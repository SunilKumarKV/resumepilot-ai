import type { Prisma } from "../generated/prisma/client.js";

const hourMs = 3_600_000;

export function listingFreshnessHours(env = process.env) {
  const hours = Number(env.JOB_LISTING_FRESHNESS_HOURS);
  return Number.isInteger(hours) && hours >= 1 && hours <= 720 ? hours : 48;
}

export function freshnessCutoff(now: Date) {
  return new Date(now.getTime() - listingFreshnessHours() * hourMs);
}

export function freshListings(now: Date): Pick<Prisma.CampusJobWhereInput, "OR"> {
  return { OR: [{ cellId: { not: null } }, { provider: null }, { lastCheckedAt: { gte: freshnessCutoff(now) } }] };
}

export function listingFreshness(job: { provider: string | null; cell: unknown; lastCheckedAt: Date | null }, now: Date) {
  if (job.cell || !job.provider) return "campus";
  if (!job.lastCheckedAt) return "unverified";
  return job.lastCheckedAt >= freshnessCutoff(now) ? "current" : "delayed";
}

export function canActOnFreshness(freshness: ReturnType<typeof listingFreshness>) {
  return freshness === "campus" || freshness === "current";
}
