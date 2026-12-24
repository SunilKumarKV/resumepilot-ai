import assert from "node:assert/strict";
import test from "node:test";
import { massCloseLimits, syncJobSource } from "../dist/jobs/sync-source.js";

const provider = "fixture-mass-close";

async function sync({ open, received, force = false }) {
  const jobs = new Map(Array.from({ length: open }, (_, id) => [String(id), "published"]));
  const runs = [];
  const db = { $transaction: (action) => action({
    $queryRaw: async () => [{ locked: true }],
    campusJob: {
      async count({ where }) {
        assert.equal(where.provider, provider);
        assert.equal(where.status, "published");
        return [...jobs].filter(([id, status]) =>
          status === where.status && !where.externalId?.notIn.includes(id)).length;
      },
      async findUnique({ where }) {
        return { status: jobs.get(where.provider_externalId.externalId) };
      },
      async upsert({ create }) { jobs.set(create.externalId, create.status); },
      async updateMany({ where, data }) {
        const omitted = where.externalId?.notIn;
        const ids = omitted ? [...jobs.keys()].filter((id) =>
          jobs.get(id) === where.status && !omitted.includes(id)) : [];
        for (const id of ids) jobs.set(id, data.status);
        return { count: ids.length };
      },
    },
    jobSyncRun: { create: async ({ data }) => runs.push(data) },
  }) };
  const result = await syncJobSource(db, { source: provider, closeMissing: true,
    async check() {
      return { complete: true, errors: [], listings: received.map((externalId) => ({
        externalId, status: "open", listing: { title: "Junior Developer", description: "Synthetic posting" },
      })) };
    },
  }, undefined, { force, collectCounts: true });
  return { result, jobs, run: runs[0] };
}

test("an empty feed for 20 published jobs records a partial run without closing any", async () => {
  const { result, jobs, run } = await sync({ open: 20, received: [] });
  assert.equal(result.outcome, "partial");
  assert.equal(result.closed, 0);
  assert.equal(run.outcome, "partial");
  assert.deepEqual(run.errors, ["mass_close_blocked"]);
  assert.ok([...jobs.values()].every((status) => status === "published"));
});

test("a blocked run still upserts received jobs without diluting the original published count", async () => {
  const received = [...Array.from({ length: 9 }, (_, id) => String(id)), ...Array.from({ length: 12 }, (_, id) => `new-${id}`)];
  const { result, jobs } = await sync({ open: 20, received });
  assert.equal(result.outcome, "partial");
  assert.equal(result.opened, 12);
  assert.equal(result.closed, 0);
  assert.equal(jobs.get("new-11"), "published");
});

for (const [name, open, remaining, force, closed] of [
  ["three missing out of twenty", 20, 17, false, 3],
  ["exactly half missing", 20, 10, false, 10],
  ["fewer than ten published", 9, 0, false, 9],
  ["an explicit force run", 20, 0, true, 20],
]) {
  test(`allows closures for ${name}`, async () => {
    const { result, jobs } = await sync({ open, received: Array.from({ length: remaining }, (_, id) => String(id)), force });
    assert.equal(result.outcome, "complete");
    assert.deepEqual(result.errors, []);
    assert.equal(result.closed, closed);
    assert.equal([...jobs.values()].filter((status) => status === "closed").length, closed);
  });
}

test("mass-close configuration accepts valid limits and falls back for invalid ones", () => {
  assert.deepEqual(massCloseLimits({}), { ratio: 0.5, minOpen: 10 });
  assert.deepEqual(massCloseLimits({ JOB_MASS_CLOSE_RATIO: "0.1", JOB_MASS_CLOSE_MIN_OPEN: "20" }), { ratio: 0.1, minOpen: 20 });
  assert.deepEqual(massCloseLimits({ JOB_MASS_CLOSE_RATIO: "1" }), { ratio: 1, minOpen: 10 });
  assert.deepEqual(massCloseLimits({ JOB_MASS_CLOSE_RATIO: "1.1", JOB_MASS_CLOSE_MIN_OPEN: "0" }), { ratio: 0.5, minOpen: 10 });
});
