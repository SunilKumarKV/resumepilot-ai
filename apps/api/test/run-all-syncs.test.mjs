import assert from "node:assert/strict";
import test from "node:test";
import { minimumSyncIntervalMs, runAllSyncs } from "../dist/jobs/run-all-syncs.js";
import { syncJobSource } from "../dist/jobs/sync-source.js";

test("disabled sync stays idle and interval has a sensible floor", async () => {
  const lines = [];
  assert.equal(await runAllSyncs({}, {}, (line) => lines.push(JSON.parse(line))), false);
  assert.deepEqual(lines, [{ event: "job_sync", source: "scheduler", outcome: "skipped", reason: "sources_disabled" }]);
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

test("an overlapping sync that cannot acquire the advisory lock never polls", async () => {
  const db = { $transaction: (callback) => callback({
    $queryRaw: async (sql, key) => {
      assert.match(sql.join(""), /pg_try_advisory_xact_lock/);
      assert.equal(key, "job-source:safe-source");
      return [{ locked: false }];
    },
  }) };
  assert.equal((await syncJobSource(db, { source: "safe-source", check: () => assert.fail("Provider was called") })).outcome, "busy");
});
