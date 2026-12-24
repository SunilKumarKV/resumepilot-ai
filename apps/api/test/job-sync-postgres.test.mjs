import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../dist/generated/prisma/client.js";
import { pruneClosedProviderJobs } from "../dist/jobs/closed-job-retention.js";
import { syncJobSource } from "../dist/jobs/sync-source.js";

const connectionString = process.env.DATABASE_URL;

test("PostgreSQL excludes a concurrent poll of the same source", { skip: !connectionString }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const source = `scheduler-overlap-${randomUUID()}`;
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const adapter = { source, async check() {
    entered.resolve();
    await release.promise;
    return { complete: true, listings: [], errors: [] };
  } };
  const first = syncJobSource(db, adapter);
  try {
    await Promise.race([entered.promise, first.then(() => assert.fail("First sync did not poll"))]);
    const second = await syncJobSource(db, { source, check: () => assert.fail("Concurrent poll reached the provider") });
    assert.equal(second.outcome, "busy");
  } finally {
    release.resolve();
    try { await first; }
    finally {
      await db.jobSyncRun.deleteMany({ where: { provider: source } });
      await db.$disconnect();
    }
  }
});

test("PostgreSQL retention preserves a saved external link and removes an unreferenced old listing", { skip: !connectionString }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const provider = `company:${randomUUID()}`;
  const rollback = new Error("Rollback synthetic retention test");
  try {
    await assert.rejects(db.$transaction(async (tx) => {
      const owner = await tx.user.create({ data: { email: `retention-${randomUUID()}@example.test`, passwordHash: "synthetic" } });
      const fields = { provider, title: "Example", description: "Synthetic listing", status: "closed", updatedAt: new Date("2020-01-01") };
      const saved = await tx.campusJob.create({ data: { ...fields, externalId: "saved", applicationUrl: "https://jobs.example.test/saved" } });
      const free = await tx.campusJob.create({ data: { ...fields, externalId: "free", applicationUrl: "https://jobs.example.test/free" } });
      await tx.savedExternalJob.create({ data: { userId: owner.id, url: saved.applicationUrl } });
      await pruneClosedProviderJobs(tx, new Date("2026-01-01"));
      assert.ok(await tx.campusJob.findUnique({ where: { id: saved.id } }));
      assert.equal(await tx.campusJob.findUnique({ where: { id: free.id } }), null);
      throw rollback;
    }), (error) => error === rollback);
  } finally { await db.$disconnect(); }
});
