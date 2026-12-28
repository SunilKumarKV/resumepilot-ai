import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../dist/generated/prisma/client.js";
import { completeJobSync } from "../dist/jobs/after-sync.js";
import { runConfiguredJobSource } from "../dist/jobs/run-all-syncs.js";

const connectionString = process.env.DATABASE_URL;

test("post-sync alerts attach once per matching subscription and a resync creates none", { skip: !connectionString }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const source = `post-sync-${randomUUID()}`;
  const users = [];
  try {
    for (let i = 0; i < 2; i++) {
      users.push(await db.user.create({ data: { email: `pipeline-${randomUUID()}@example.test`, passwordHash: "fixture" } }));
    }
    const nextCheckAt = new Date(Date.now() + 86_400_000);
    const subscriptions = await Promise.all([users[0], users[0], users[1]].map(({ id }, index) => db.savedJobSearch.create({
      data: { userId: id, name: `Search ${index}`, filters: { q: source }, frequency: "daily", nextCheckAt },
    })));
    const adapter = { source, async check() {
      return { complete: true, errors: [], listings: [{ externalId: "job", status: "open",
        listing: { title: source, description: "Synthetic listing" } }] };
    } };
    async function sync() {
      const changes = { openedIds: [], publishedIds: [] };
      assert.equal(await runConfiguredJobSource(db, source, () => adapter, 0, () => {}, false, changes), false);
      await completeJobSync(db, changes, { JOB_EMBEDDINGS: "disabled" });
      return changes;
    }
    const first = await sync();
    assert.equal(first.openedIds.length, 1);
    const second = await sync();
    assert.deepEqual(second.openedIds, []);
    const notifications = await db.jobNotification.findMany({ where: { jobId: first.openedIds[0] } });
    assert.equal(notifications.length, 2);
    assert.deepEqual(notifications.flatMap(({ searchIds }) => searchIds).sort(), subscriptions.map(({ id }) => id).sort());
    assert.equal((await db.savedJobSearch.findUniqueOrThrow({ where: { id: subscriptions[0].id } })).nextCheckAt.getTime(), nextCheckAt.getTime());
  } finally {
    await db.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } });
    await db.campusJob.deleteMany({ where: { provider: source } });
    await db.jobSyncRun.deleteMany({ where: { provider: source } });
    await db.$disconnect();
  }
});

test("post-sync queues one embedding work item per published listing without contacting a provider", async (t) => {
  const id = randomUUID();
  t.mock.method(globalThis, "fetch", async () => assert.fail("Embedding provider should not be called by sync"));
  const queued = [];
  const db = {
    $queryRaw: async () => [{ ready: true }],
    $executeRaw: async (sql, ...values) => { queued.push({ sql: sql.join(""), values }); return 1; },
  };
  await completeJobSync(db, { publishedIds: [id, id], openedIds: [] }, { JOB_EMBEDDINGS: "fake" });
  assert.equal(queued.length, 1);
  assert.match(queued[0].sql, /INSERT INTO job_search.embeddings/);
  assert.match(queued[0].sql, /ON CONFLICT \(job_id\) DO UPDATE/);
  assert.ok(queued[0].values.includes(1));
});
