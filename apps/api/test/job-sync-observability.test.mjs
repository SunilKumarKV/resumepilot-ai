import assert from "node:assert/strict";
import test from "node:test";
import { auditSyncFailure } from "../dist/jobs/sync-observability.js";
import { syncJobSource } from "../dist/jobs/sync-source.js";

test("records one audit at the threshold of three failures", async () => {
  let outcomes = ["failed", "failed", "failed", "complete"];
  const entries = [];
  const tx = {
    jobSyncRun: { findMany: async ({ where }) => {
      assert.deepEqual(where.outcome, { not: "skipped" });
      return outcomes.map((outcome) => ({ outcome }));
    } },
    operationsAudit: { create: async ({ data }) => entries.push(data) },
  };
  await auditSyncFailure(tx, "company:fixture");
  outcomes = ["failed", "failed", "failed", "failed"];
  await auditSyncFailure(tx, "company:fixture");
  assert.deepEqual(entries, [{ action: "job_sync_failure_streak", target: "company:fixture", detail: { failures: 3 } }]);
});

test("scheduled syncs report counts and record interval skips", async () => {
  const runs = [];
  let last;
  const tx = {
    $queryRaw: async () => [{ locked: true }],
    jobSyncRun: {
      create: async ({ data }) => { runs.push(data); last = data; },
      findFirst: async () => last,
    },
    campusJob: {
      findUnique: async () => null,
      upsert: async () => ({}),
      updateMany: async () => ({ count: 0 }),
    },
  };
  const db = { $transaction: (callback) => callback(tx) };
  const adapter = { source: "fixture", check: async () => ({
    complete: true, errors: [], listings: [{ externalId: "new", status: "open", listing: { title: "Engineer", description: "Build tools" } }],
  }) };
  const result = await syncJobSource(db, adapter, new Date(), { collectCounts: true });
  assert.equal(result.opened, 1);
  const skipped = await syncJobSource(db, adapter, new Date(), { collectCounts: true, minimumIntervalMs: 60_000 });
  assert.equal(skipped.outcome, "skipped");
  assert.equal(runs.length, 2);
});

test("sync health exposes only a successful timestamp and visible open count", async () => {
  const { JobSyncController } = await import("../dist/admin/job-sync.controller.js");
  const stamp = new Date("2026-06-01");
  const controller = new JobSyncController({
    jobSyncRun: { findFirst: async ({ select, where }) => {
      assert.deepEqual(select, { completedAt: true });
      assert.equal(where.outcome, "complete");
      return { completedAt: stamp };
    } },
    campusJob: { count: async ({ where }) => {
      assert.equal(where.status, "published");
      assert.equal(where.duplicateOfId, null);
      return 7;
    } },
  });
  assert.deepEqual(await controller.health(), { jobs: { lastSuccessfulSyncAt: stamp, openListings: 7 } });
});
