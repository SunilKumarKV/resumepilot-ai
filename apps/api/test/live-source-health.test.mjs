import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../dist/generated/prisma/client.js";
import { companyBoardAdapter } from "../dist/jobs/providers/public-boards.js";
import { syncJobSource } from "../dist/jobs/sync-source.js";
import { enabledJobSourceHealth, configuredJobSources } from "../dist/jobs/source-health.js";
import { listingFreshness, listingFreshnessHours } from "../dist/jobs/listing-freshness.js";
import { presentLiveJobs } from "../dist/jobs/present-live-jobs.js";
import { alertNewListings } from "../dist/job-alerts/worker.js";
import { visibleJobAlerts } from "../dist/job-alerts/visible-alerts.js";
import { reconcileProviderDuplicates } from "../dist/jobs/provider-deduplication.js";

const timestamp = (offset = 0) => new Date(Date.UTC(2026, 11, 20, offset));

test("freshness uses a bounded window and treats missing provider checks as unknown", () => {
  assert.equal(listingFreshnessHours({}), 48);
  assert.equal(listingFreshnessHours({ JOB_LISTING_FRESHNESS_HOURS: "12" }), 12);
  assert.equal(listingFreshnessHours({ JOB_LISTING_FRESHNESS_HOURS: "721" }), 48);
  assert.equal(listingFreshness({ provider: "company:example", cell: null, lastCheckedAt: null }, timestamp()), "unverified");
  assert.equal(listingFreshness({ provider: null, cell: { id: "campus" }, lastCheckedAt: null }, timestamp()), "campus");
});

test("approved board checks stay independent through partial sync, failure, staleness and recovery", async (t) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const previous = process.env.ENABLE_COMPANY_BOARD_SYNC;
  process.env.ENABLE_COMPANY_BOARD_SYNC = "true";
  const boardIds = [];
  const userIds = [];
  const sourceKey = (id) => `company:${id}`;
  t.after(async () => {
    if (previous === undefined) delete process.env.ENABLE_COMPANY_BOARD_SYNC;
    else process.env.ENABLE_COMPANY_BOARD_SYNC = previous;
    try {
      await db.user.deleteMany({ where: { id: { in: userIds } } });
      await db.campusJob.deleteMany({ where: { provider: { in: boardIds.map(sourceKey) } } });
      await db.jobSyncRun.deleteMany({ where: { provider: { in: boardIds.map(sourceKey) } } });
      await db.jobSourceCompany.deleteMany({ where: { id: { in: boardIds } } });
    } finally {
      await db.$disconnect();
    }
  });
  const user = await db.user.create({ data: { email: `health-${randomUUID()}@example.test`, passwordHash: "synthetic" } });
  userIds.push(user.id);
  async function createBoard(displayName) {
    const board = await db.jobSourceCompany.create({ data: {
      provider: "greenhouse", slug: randomUUID(), displayName, enabled: true,
      permissionBasis: "company_permission", permissionNote: "Synthetic approval fixture", createdBy: user.id,
    } });
    boardIds.push(board.id);
    return board;
  }
  const healthy = await createBoard("Healthy board");
  const delayed = await createBoard("Delayed board");
  const never = await createBoard("Unpolled board");
  const posting = (id, name) => ({
    id, internal_job_id: id, title: name,
    absolute_url: `https://jobs.example.test/${randomUUID()}`, content: "<p>JavaScript developer</p>",
  });
  const a = posting(1, "Developer A");
  const b = posting(2, "Developer B");
  const c = posting(3, "Developer C");

  async function check(board, jobs, now, total = jobs.length, status = 200) {
    const adapter = companyBoardAdapter(board, async (url) => {
      assert.equal(new URL(url).hostname, "boards-api.greenhouse.io");
      assert.equal(new URL(url).searchParams.get("content"), "true");
      return Response.json({ jobs, meta: { total } }, { status, headers: { "Retry-After": "0" } });
    });
    return syncJobSource(db, { ...adapter, closeMissing: true }, now);
  }
  await check(delayed, [b, c], timestamp());
  await check(healthy, [a], timestamp(10));
  await check(healthy, [a], timestamp(52));
  const job = await db.campusJob.findUniqueOrThrow({
    where: { provider_externalId: { provider: sourceKey(delayed.id), externalId: String(b.id) } },
    include: { cell: true },
  });
  const search = await db.savedJobSearch.create({ data: {
    userId: user.id, name: "Developer roles", filters: { q: "Developer" },
    frequency: "daily", nextCheckAt: timestamp(1),
  } });
  assert.equal(await alertNewListings(db, [job.id], timestamp(24)), 1);
  const health = async (now) => {
    const sources = await configuredJobSources(db);
    return Object.fromEntries((await enabledJobSourceHealth(db, sources, now)).map((source) => [source.source, source]));
  };
  const late = await health(timestamp(53));
  assert.equal(late[sourceKey(healthy.id)].state, "current");
  assert.equal(late[sourceKey(delayed.id)].state, "delayed");
  assert.equal(late[sourceKey(never.id)].state, "never_synced");
  const [stale] = await presentLiveJobs(db, [job], timestamp(53));
  assert.equal(stale.applicationUrl, null);
  assert.equal(stale.freshness, "delayed");
  assert.deepEqual(await visibleJobAlerts(db, user.id, timestamp(53)), []);
  assert.equal(await alertNewListings(db, [job.id], timestamp(53)), 0);

  assert.equal((await check(delayed, [], timestamp(54), 2, 503)).outcome, "failed");
  const failure = (await health(timestamp(54)))[sourceKey(delayed.id)];
  assert.equal(failure.state, "unavailable");
  assert.equal(+failure.lastSuccessfulSyncAt, +timestamp());
  assert.equal((await check(delayed, [c], timestamp(55), 2)).outcome, "partial");
  assert.equal((await check(delayed, [c, c], timestamp(56))).outcome, "partial");
  assert.equal((await db.campusJob.findUniqueOrThrow({ where: { id: job.id } })).status, "published");
  assert.equal((await visibleJobAlerts(db, user.id, timestamp(56))).length, 0);

  await check(delayed, [b, c], timestamp(57));
  const recovered = await db.campusJob.findUniqueOrThrow({ where: { id: job.id }, include: { cell: true } });
  assert.equal((await presentLiveJobs(db, [recovered], timestamp(57)))[0].applicationUrl, b.absolute_url);
  assert.equal((await health(timestamp(57)))[sourceKey(delayed.id)].state, "current");
  assert.equal((await visibleJobAlerts(db, user.id, timestamp(57))).length, 1);
  assert.equal(await alertNewListings(db, [job.id], timestamp(57)), 0);
  assert.equal(await db.jobNotification.count({ where: { searchIds: { has: search.id } } }), 1);

  // A separately imported copy remains one discoverable listing and its
  // provider link retains its own freshness instead of inheriting the primary's.
  const duplicate = { ...a, id: 4, internal_job_id: 4 };
  const mirror = await createBoard(healthy.displayName);
  await check(mirror, [duplicate], timestamp(58));
  await reconcileProviderDuplicates(db, timestamp(58));
  const active = await db.campusJob.findMany({ where: { provider: { in: boardIds.map(sourceKey) }, applicationUrl: a.absolute_url } });
  assert.equal(active.length, 2);
  assert.equal(active.filter((row) => row.duplicateOfId === null).length, 1);

  await db.campusJob.update({ where: { id: job.id }, data: { closingDate: timestamp() } });
  const expiredAdapter = { source: sourceKey(delayed.id), closeMissing: true,
    async check() { return { listings: [], errors: [{ code: "partial" }], complete: false }; } };
  await syncJobSource(db, expiredAdapter, timestamp(59));
  assert.equal((await db.campusJob.findUniqueOrThrow({ where: { id: job.id } })).status, "closed");
  await check(delayed, [c], timestamp(60));
  assert.equal(await db.campusJob.count({ where: { provider: sourceKey(delayed.id), status: "published" } }), 1);
  assert.deepEqual(await visibleJobAlerts(db, user.id, timestamp(60)), []);
});
