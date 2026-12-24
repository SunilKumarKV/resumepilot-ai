import assert from "node:assert/strict";
import test from "node:test";
import { closedRetentionDays, pruneClosedProviderJobs } from "../dist/jobs/closed-job-retention.js";
import { syncJobSource } from "../dist/jobs/sync-source.js";

test("only a complete snapshot closes omitted listings, including at the page cap", async () => {
  for (const mode of ["complete", "partial", "cap"]) {
    let calls = 0;
    const writes = [];
    const db = { $transaction: (action) => action({
      $queryRaw: async () => [{ locked: true }],
      campusJob: { count: async () => 0, updateMany: async (query) => writes.push(query) },
      jobSyncRun: { create: async () => ({}) },
    }) };
    const result = await syncJobSource(db, { source: "fixture", closeMissing: true,
      async check() {
        calls++;
        return { listings: [], errors: [], complete: mode !== "partial", nextCursor: mode === "cap" ? String(calls) : undefined };
      },
    });
    assert.equal(writes.some(({ where }) => where.externalId?.notIn), mode === "complete");
    if (mode === "cap") {
      assert.equal(calls, 20);
      assert.equal(result.outcome, "partial");
      assert.ok(result.errors.includes("pagination_limit"));
    }
  }
});

test("retention defaults to 90 days and protects linked or snapshotted records", async () => {
  assert.equal(closedRetentionDays({}), 90);
  const deleted = await pruneClosedProviderJobs({
    $executeRaw(sql, cutoff) {
      assert.equal(cutoff.toISOString(), "2026-03-01T00:00:00.000Z");
      const query = sql.join("");
      for (const table of ["applications", "job_notifications", "saved_external_jobs", "saved_analyses", "application_workflows", "saved_job_searches"]) {
        assert.ok(query.includes(`NOT EXISTS (SELECT 1 FROM ${table}`));
      }
      assert.match(query, /job\.status = 'closed'/);
      assert.match(query, /job\.cell_id IS NULL/);
      return 0;
    },
  }, new Date("2026-05-30T00:00:00Z"), {});
  assert.equal(deleted, 0);
});
