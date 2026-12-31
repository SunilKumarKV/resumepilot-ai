import { freshListings } from "../jobs/listing-freshness.js";
import { productionApplicationVisibility } from "../jobs/production-visibility.js";
import { withLiveSourceKind } from "../jobs/job-source-kind.js";
import type { Prisma } from "../generated/prisma/client.js";
import { campusJobWhere, utcDay } from "../placement/access.js";

export async function visibleJobAlerts(tx: Prisma.TransactionClient, userId: string, now = new Date()) {
  const today = utcDay(now);

  const searches = await tx.savedJobSearch.findMany({ where: { userId }, select: { id: true, frequency: true, deadlineReminders: true } });
  const active = searches.filter(({ frequency }) => frequency).map(({ id }) => id);
  const reminders = searches.some(({ deadlineReminders }) => deadlineReminders);
  const scope = campusJobWhere(userId, now);
  const job = { ...scope, AND: [...scope.AND, freshListings(now)], duplicateOfId: null };
  const branches: Prisma.JobNotificationWhereInput[] = [];
  if (active.length) branches.push({ eventKey: "new-match", searchIds: { hasSome: active } });
  if (reminders) branches.push({ eventKey: { startsWith: "deadline:" }, job: {
    ...job, closingDate: { gte: today }, applications: { some: { userId, ...productionApplicationVisibility(), stage: { not: "closed" } } },
  } });
  if (!branches.length) return [];
  const rows = await tx.jobNotification.findMany({
    where: { userId, job, OR: branches },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
    select: { id: true, eventKey: true, createdAt: true, readAt: true, emailedAt: true,
      job: { select: { id: true, title: true, closingDate: true, provider: true, cell: { select: { name: true } } } },
    },
  });
  return rows.flatMap(({ eventKey, ...row }) => {
    const kind = eventKey === "new-match" ? "match" : "deadline";
    if (kind === "deadline" && eventKey !== `deadline:${row.job.closingDate?.toISOString().slice(0, 10)}`) return [];
    return [{ ...row, job: withLiveSourceKind(row.job), kind }];
  });
}
