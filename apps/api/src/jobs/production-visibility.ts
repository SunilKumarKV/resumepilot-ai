import type { Prisma } from "../generated/prisma/client.js";
import { syntheticJobSource } from "./job-source-kind.js";

export function productionLiveJobVisibility(): Pick<Prisma.CampusJobWhereInput, "OR"> {
  return process.env.NODE_ENV === "production"
    ? { OR: [{ provider: null }, { provider: { not: syntheticJobSource } }] }
    : {};
}

export function productionApplicationVisibility(): Pick<Prisma.ApplicationWhereInput, "AND"> {
  return process.env.NODE_ENV === "production" ? {
    AND: [
      { sample: false },
      { OR: [{ externalSource: null }, { externalSource: { not: syntheticJobSource } }] },
      { OR: [{ campusJobId: null }, { campusJob: productionLiveJobVisibility() }] },
    ],
  } : {};
}

export async function productionReportVisibility(db: Prisma.TransactionClient): Promise<Pick<Prisma.SavedAnalysisWhereInput, "practice" | "AND">> {
  if (process.env.NODE_ENV !== "production") return {};
  // Legacy reports lack a relation to their job. Match the provider marker,
  // since snapshot attribution can also be a user-entered placement cell name.
  const fixtures = await db.campusJob.findMany({
    where: { provider: syntheticJobSource }, select: { id: true },
  });
  return {
    practice: false,
    AND: [
      { jobSource: { not: "sample" } },
      ...(fixtures.length ? [{ NOT: { jobSource: "campus" as const, jobId: { in: fixtures.map(({ id }) => id) } } }] : []),
    ],
  };
}
