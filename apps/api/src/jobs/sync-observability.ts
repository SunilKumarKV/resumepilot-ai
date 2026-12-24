import type { Prisma } from "../generated/prisma/client.js";

export const emptySyncCounts = () => ({ opened: 0, updated: 0, closed: 0 });

export async function auditSyncFailure(tx: Prisma.TransactionClient, provider: string) {
  const recent = await tx.jobSyncRun.findMany({
    where: { provider, outcome: { not: "skipped" } },
    orderBy: [{ completedAt: "desc" }, { id: "desc" }], take: 4, select: { outcome: true },
  });
  if (recent.length >= 3 && recent.slice(0, 3).every(({ outcome }) => outcome === "failed") && recent[3]?.outcome !== "failed") {
    await tx.operationsAudit.create({
      data: { action: "job_sync_failure_streak", target: provider.slice(0, 80), detail: { failures: 3 } },
    });
  }
}
