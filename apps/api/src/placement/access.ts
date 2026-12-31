import { productionLiveJobVisibility } from "../jobs/production-visibility.js";
import { showPracticeJobs, syntheticJobSource } from "../jobs/job-source-kind.js";
import { NotFoundException } from "@nestjs/common";
import { z } from "zod";
import type { DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";

export const noCell = () => new NotFoundException("Placement cell not found or access is unavailable.");

export function placementId(value: string) {
  if (!z.uuid().safeParse(value).success) throw noCell();
  return value;
}

export function utcDay(now = new Date()) {
  return new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
}

export function liveJobAudience(userId: string): Prisma.CampusJobWhereInput {
  return { AND: [productionLiveJobVisibility()], OR: [
    { cellId: null, provider: { not: null, ...(showPracticeJobs() ? {} : { notIn: [syntheticJobSource] }) } },
    { cell: { is: { memberships: { some: { userId, role: "student" } } } } },
  ] };
}

export function campusJobWhere(userId: string, now = new Date()) {
  return {
    status: "published" as const,
    AND: [liveJobAudience(userId), { OR: [{ closingDate: null }, { closingDate: { gte: utcDay(now) } }] }],
  };
}

export async function asCoordinator<T>(
  db: DatabaseService, cellId: string, userId: string, run: (transaction: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(async (transaction) => {
        const member = await transaction.placementMembership.findUnique({
          where: { cellId_userId: { cellId: placementId(cellId), userId }, role: "coordinator" },
          select: { userId: true },
        });
        if (!member) throw noCell();
        return run(transaction);
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt < 2 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") continue;
      throw error;
    }
  }
}
