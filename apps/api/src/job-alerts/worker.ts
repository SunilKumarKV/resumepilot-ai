import { freshListings } from "../jobs/listing-freshness.js";
import { productionApplicationVisibility } from "../jobs/production-visibility.js";
import { Prisma } from "../generated/prisma/client.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { filteredCampusJobs, storedLiveFilters } from "../jobs/live-filters.js";
import type { LiveFilters } from "../jobs/live-filters.js";
import { campusJobWhere, utcDay } from "../placement/access.js";
import { nextDigest } from "./schedule.js";

export async function serial<T>(db: PrismaClient, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(run, { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt < 3 && error instanceof Prisma.PrismaClientKnownRequestError &&
          ["P2034", "P2002"].includes(error.code)) continue;
      throw error;
    }
  }
}

export async function matchingIds(tx: Prisma.TransactionClient, userId: string, filters: LiveFilters, now = new Date(), jobIds?: string[]) {
  const where = await filteredCampusJobs(tx, userId, filters, now);
  const jobs = await tx.campusJob.findMany({ where: { ...where, AND: [...where.AND, freshListings(now)], ...(jobIds && { id: { in: jobIds } }), duplicateOfId: null }, orderBy: { id: "asc" }, select: { id: true } });
  return jobs.map(({ id }) => id);
}

async function checkSearch(db: PrismaClient, id: string, now: Date, published?: string[]) {
  return serial(db, async (tx) => {
    const search = await tx.savedJobSearch.findUnique({ where: { id } });
    if (!search?.frequency || !search.nextCheckAt || (!published && search.nextCheckAt > now)) return 0;
    const matches = await matchingIds(tx, search.userId, storedLiveFilters.parse(search.filters), now, published);
    const previous = new Set(search.matchedJobIds);
    const newIds = matches.filter((value) => !previous.has(value));
    const { userId } = search;
    const eventKey = "new-match";
    let added = 0;
    if (newIds.length) {
      const result = await tx.jobNotification.createMany({
        data: newIds.map((jobId) => ({ userId, jobId, eventKey, searchIds: [id], createdAt: now })),
        skipDuplicates: true,
      });
      added = result.count;
      await tx.jobNotification.updateMany({
        where: { userId, eventKey, jobId: { in: newIds }, NOT: { searchIds: { has: id } } },
        data: { searchIds: { push: id } },
      });
    }
    if (published) {
      if (newIds.length) await tx.savedJobSearch.update({ where: { id }, data: { matchedJobIds: { push: newIds } } });
      return added;
    }
    let nextCheckAt = nextDigest(search.nextCheckAt, search.frequency, search.timezone);
    while (nextCheckAt <= now) nextCheckAt = nextDigest(nextCheckAt, search.frequency, search.timezone);
    await tx.savedJobSearch.update({ where: { id }, data: { nextCheckAt, matchedJobIds: matches } });
    return added;
  });
}

async function checkDeadlines(db: PrismaClient, userId: string, now: Date) {
  return serial(db, async (tx) => {
    const optedIn = await tx.savedJobSearch.findFirst({ where: { userId, deadlineReminders: true }, select: { id: true } });
    if (!optedIn) return { deadlines: 0, interviews: 0 };
    const today = utcDay(now);
    const through = new Date(today);
    through.setUTCDate(today.getUTCDate() + 3);
    const scope = campusJobWhere(userId, now);
    const jobs = await tx.campusJob.findMany({
      where: { ...scope, AND: [...scope.AND, freshListings(now)], duplicateOfId: null, applications: { some: { userId, ...productionApplicationVisibility(), stage: { not: "closed" } } },
        closingDate: { gte: today, lte: through } },
      select: { id: true, closingDate: true },
    });
    const notifications = jobs.length ? await tx.jobNotification.createMany({
      data: jobs.map(({ id, closingDate }) => ({
        userId, jobId: id, eventKey: `deadline:${closingDate!.toISOString().slice(0, 10)}`, createdAt: now,
      })),
      skipDuplicates: true,
    }) : { count: 0 };
    const interviews = await tx.application.findMany({
      where: { userId, ...productionApplicationVisibility(), stage: { not: "closed" }, outcome: null,
        interviewAt: { gt: now, lte: new Date(+now + 24 * 60 * 60 * 1000) } },
      select: { id: true, interviewAt: true },
    });
    const notices = interviews.length ? await tx.accountNotice.createMany({
      data: interviews.map(({ id, interviewAt }) => ({
        userId, kind: "interview_reminder", applicationId: id, reminderAt: interviewAt, createdAt: now,
      })),
      skipDuplicates: true,
    }) : { count: 0 };
    return { deadlines: notifications.count, interviews: notices.count };
  });
}

export async function alertNewListings(db: PrismaClient, ids: string[], now = new Date()) {
  if (!ids.length) return 0;
  const searches = await db.savedJobSearch.findMany({ where: { frequency: { not: null }, nextCheckAt: { not: null } }, select: { id: true } });
  let added = 0;
  for (const { id } of searches) added += await checkSearch(db, id, now, ids);
  return added;
}

export async function runJobAlerts(db: PrismaClient, now = new Date()) {
  const [due, reminders] = await Promise.all([
    db.savedJobSearch.findMany({ where: { nextCheckAt: { lte: now } }, select: { id: true } }),
    db.savedJobSearch.findMany({ where: { deadlineReminders: true }, distinct: ["userId"], select: { userId: true } }),
  ]);
  let digests = 0;
  let deadlines = 0;
  let interviews = 0;
  let errors = 0;
  for (const { id } of due) {
    try { digests += await checkSearch(db, id, now); }
    catch { errors++; }
  }
  for (const { userId } of reminders) {
    try {
      const result = await checkDeadlines(db, userId, now);
      deadlines += result.deadlines;
      interviews += result.interviews;
    }
    catch { errors++; }
  }
  return { digests, deadlines, interviews, errors };
}
