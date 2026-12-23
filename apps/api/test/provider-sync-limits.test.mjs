import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { adzunaAdapter } from "../dist/jobs/providers/adzuna.js";
import { providerSyncLimits } from "../dist/jobs/providers/public-boards.js";
import { SourceUnavailable, syncJobSource } from "../dist/jobs/sync-source.js";

const env = {
  ENABLE_ADZUNA_SYNC: "true", ADZUNA_APP_ID: "fixture", ADZUNA_APP_KEY: "fixture", ADZUNA_COUNTRY: "in",
};

function database(expectedTimeout) {
  return {
    $transaction(action, options) {
      assert.equal(options.timeout, expectedTimeout);
      return action({
        $queryRaw: async () => [{ locked: true }],
        campusJob: { updateMany: async () => ({}), upsert: async () => ({}) },
        jobSyncRun: { create: async () => ({}) },
      });
    },
  };
}

test("a five-second provider response succeeds with provider limits and fails with fixture defaults", async () => {
  const adapter = adzunaAdapter(env, async (_url, { signal }) => {
    await delay(5000, undefined, { signal });
    return Response.json({ count: 1, results: [{
      id: "42", title: "Engineer", description: "Build tools.", redirect_url: "https://jobs.example.test/42",
    }] });
  });
  const fixture = { source: "Synthetic feed", check: adapter.check };
  const [providerResult, fixtureResult] = await Promise.all([
    syncJobSource(database(630_000), adapter),
    syncJobSource(database(45_000), fixture),
  ]);
  assert.equal(providerResult.outcome, "complete");
  assert.equal(providerResult.checked, 1);
  assert.equal(fixtureResult.outcome, "failed");
  assert.equal(fixtureResult.checked, 0);
});

test("provider limits use the documented defaults and caps", () => {
  assert.deepEqual(providerSyncLimits({}), { pageTimeoutMs: 15_000, syncDeadlineMs: 600_000 });
  assert.deepEqual(providerSyncLimits({
    JOB_PROVIDER_TIMEOUT_MS: "60001", JOB_SYNC_DEADLINE_MS: "1800001",
  }), { pageTimeoutMs: 60_000, syncDeadlineMs: 1_800_000 });
});

test("provider retries accept longer waits while over-cap requests defer polling", async () => {
  let attempts = 0;
  const result = await syncJobSource(database(630_000), {
    source: "Provider retry fixture",
    ...providerSyncLimits({}),
    async check() {
      attempts++;
      if (attempts === 1) throw new SourceUnavailable(2_100);
      return { listings: [], complete: true, errors: [] };
    },
  });
  assert.equal(attempts, 2);
  assert.equal(result.outcome, "complete");

  attempts = 0;
  const deferred = await syncJobSource(database(630_000), {
    source: "Provider deferred fixture",
    ...providerSyncLimits({}),
    async check() {
      attempts++;
      throw new SourceUnavailable(30_001);
    },
  });
  assert.equal(attempts, 1);
  assert.deepEqual(deferred.errors, ["source_unavailable"]);
});
