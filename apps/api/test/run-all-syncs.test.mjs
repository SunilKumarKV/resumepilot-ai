import assert from "node:assert/strict";
import test from "node:test";
import { minimumSyncIntervalMs, runAllSyncs } from "../dist/jobs/run-all-syncs.js";
import { syncJobSource } from "../dist/jobs/sync-source.js";

test("disabled sync stays idle and interval has a sensible floor", async () => {
  assert.equal(await runAllSyncs({}, {}), false);
  assert.equal(minimumSyncIntervalMs({}), 360 * 60_000);
  assert.equal(minimumSyncIntervalMs({ JOB_SYNC_MIN_INTERVAL_MINUTES: "1" }), 15 * 60_000);
});

test("minimum interval is checked after taking the source lock, before calling the provider", async () => {
  const calls = [];
  const db = { $transaction: (callback) => callback({
    $queryRaw: async () => { calls.push("lock"); return [{ locked: true }]; },
    jobSyncRun: { findFirst: async () => { calls.push("latest"); return { completedAt: new Date() }; } },
  }) };
  const adapter = { source: "safe-source", check: () => assert.fail("Provider was called") };
  assert.equal((await syncJobSource(db, adapter, new Date(), { minimumIntervalMs: 900_000 })).outcome, "skipped");
  assert.deepEqual(calls, ["lock", "latest"]);
});
