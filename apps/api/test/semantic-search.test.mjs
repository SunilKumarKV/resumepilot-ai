import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { Embeddings } from "../dist/semantic/embeddings.js";
import { JobIndex } from "../dist/semantic/job-index.js";
import { FakeResumeProvider } from "../dist/analysis/providers.js";
import { emptyExtraction } from "../dist/analysis/schema.js";

async function start(t) {
  const values = { JOB_EMBEDDINGS: "fake", AI_PROVIDER: "fake", NODE_ENV: "test", WEB_ORIGIN: "http://localhost:3000" };
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  let app;
  try { app = await NestFactory.create(AppModule, { logger: false, abortOnError: false }); }
  finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
  const db = app.get(DatabaseService);
  const index = app.get(JobIndex);
  const cells = [];
  const emails = [];
  t.after(async () => {
    try {
      await db.placementCell.deleteMany({ where: { id: { in: cells } } });
      await db.user.deleteMany({ where: { email: { in: emails } } });
    } finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  async function send(path, cookie, body) {
    return fetch(new URL(path, url), { method: body === undefined ? "GET" : "POST",
      headers: { Origin: values.WEB_ORIGIN, ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: JSON.stringify(body),
    });
  }
  async function candidate() {
    const email = `vectors-${randomUUID()}@example.test`;
    emails.push(email);
    const login = { email, password: "Synthetic-Vector-2026" };
    assert.equal((await send("/auth/register", undefined, { ...login, displayName: "Synthetic" })).status, 201);
    const signIn = await send("/auth/login", undefined, login);
    assert.equal(signIn.status, 200);
    return { id: (await signIn.json()).id, cookie: signIn.headers.get("set-cookie").split(";")[0] };
  }
  async function cell(userId) {
    const row = await db.placementCell.create({ data: { slug: randomUUID(), name: "Synthetic campus" } });
    cells.push(row.id);
    if (userId) await db.placementMembership.create({ data: { cellId: row.id, userId, role: "student" } });
    return row.id;
  }
  const create = (cellId, title, description = "", more = {}) => db.campusJob.create({
    data: { cellId, title, description, status: "published", ...more },
  });
  async function backfill() {
    const fixtures = await db.campusJob.findMany({ where: { cellId: { in: cells } }, select: { id: true } });
    for (const { id } of fixtures) {
      await index.enqueue(1, id);
      await index.processOne(id);
    }
  }
  return { db, index, embeddings: app.get(Embeddings), send, candidate, cell, create, backfill };
}

const requireVector = { skip: process.env.VERIFY_JOB_VECTOR !== "true" && "Run db:vector and set VERIFY_JOB_VECTOR=true." };

test("hybrid ranking improves fixture top five and excludes restricted, closed, and filtered jobs", requireVector, async (t) => {
  const { db, index, send, candidate, cell, create, backfill } = await start(t);
  assert.equal(await index.available(), true);
  const [{ version }] = await db.$queryRaw`SELECT extversion AS version FROM pg_extension WHERE extname = 'vector'`;
  assert.ok(version);
  const user = await candidate();
  const other = await candidate();
  const allowed = await cell(user.id);
  const restricted = await cell(other.id);
  const exact = await create(allowed, "Help Desk Associate", "Troubleshoot requests", { location: "Kochi" });
  const synonym = await create(allowed, "IT Support Analyst", "Resolve user incidents", { location: "Kochi" });
  const alternate = await create(allowed, "Technical Support Associate", "Assist users with tickets", { location: "Pune" });
  const irrelevant = await create(allowed, "Payroll specialist", "Reconcile accounting balances", { location: "Kochi" });
  const hidden = await create(restricted, "Help Desk Supervisor", "Handle complex support requests");
  const closing = await create(allowed, "Help Desk Intern", "Assist customers");
  const expiring = await create(allowed, "Help Desk Temporary", "Temporary support");
  await backfill();
  await db.campusJob.update({ where: { id: expiring.id }, data: { closingDate: new Date(Date.now() - 86_400_000) } });
  await db.campusJob.update({ where: { id: closing.id }, data: { status: "closed" } });

  const get = async (path, who = user) => {
    const response = await send(path, who.cookie);
    assert.equal(response.status, 200);
    return response.json();
  };
  const q = "q=help+desk";
  const keyword = await get(`/live-jobs?${q}`);
  const hybrid = await get(`/live-jobs/hybrid?${q}`);
  assert.equal(hybrid.mode, "hybrid");
  const relevant = new Set([exact.id, synonym.id, alternate.id]);
  const topFive = (result) => result.listings.slice(0, 5).filter(({ id }) => relevant.has(id)).length;
  assert.equal(topFive(keyword), 1);
  assert.equal(topFive(hybrid), 3);
  t.diagnostic(`Relevant in top five: keyword ${topFive(keyword)}, hybrid ${topFive(hybrid)}; pgvector ${version}.`);
  assert.deepEqual(hybrid.listings.map(({ id }) => id).sort(), [...relevant].sort());
  assert.deepEqual((await get(`/live-jobs/hybrid?${q}&location=Kochi`)).listings.map(({ id }) => id).sort(), [exact.id, synonym.id].sort());
  assert.deepEqual((await get(`/live-jobs/hybrid?${q}`, other)).listings.map(({ id }) => id), [hidden.id]);

  const goal = (await db.careerGoal.create({ data: { userId: user.id, role: "Help Desk", weeklyMinutes: 60, milestones: [] } })).id;
  const payload = { question: "help desk", provider: "fake", consent: true };
  const explored = await send(`/career/${goal}/explore`, user.cookie, payload);
  assert.equal(explored.status, 201);
  const suggestions = (await explored.json()).suggestions;
  assert.ok(suggestions.length >= 2);
  assert.ok(suggestions.every(({ source }) => relevant.has(source.id)));
  assert.ok(suggestions.some(({ source }) => source.excerpt === "Resolve user incidents"));
  assert.equal((await send(`/career/${goal}/explore`, other.cookie, payload)).status, 404);
  t.mock.method(FakeResumeProvider.prototype, "careerRoadmap", async () => ({
    items: [{ source: 19, action: "practice", resourceIds: [] }],
  }));
  assert.equal((await send(`/career/${goal}/explore`, user.cookie, payload)).status, 503);

  const resume = await db.resume.create({ data: {
    userId: user.id, fileName: "Synthetic.pdf", fileSize: 1, extractedText: "synthetic",
    analysis: { create: { extraction: { ...emptyExtraction(), skills: [{ name: "IT Support", details: null, sourceExcerpt: "IT Support" }] } } },
  } });
  const semantic = { resumeId: resume.id, jobId: synonym.id, consent: true };
  assert.equal((await send("/semantic-relevance", user.cookie, { ...semantic, consent: false })).status, 400);
  assert.equal((await send("/semantic-relevance", other.cookie, semantic)).status, 404);
  assert.equal((await (await send("/semantic-relevance", user.cookie, semantic)).json()).available, true);
  assert.ok(!hybrid.listings.some(({ id }) => [hidden.id, irrelevant.id, closing.id, expiring.id].includes(id)));
});

test("backfill deduplicates, retries provider outages, fences edited and deleted sources, and rolls model versions", requireVector, async (t) => {
  const { db, index, embeddings, send, candidate, cell, create, backfill } = await start(t);
  const user = await candidate();
  const campus = await cell(user.id);
  const job = await create(campus, "IT Support Engineer", "Resolve tickets");
  await backfill();
  const row = async () => (await db.$queryRaw`SELECT revision, model, attempts, embedding IS NOT NULL AS indexed
    FROM job_search.embeddings WHERE job_id = ${job.id}::uuid`)[0];
  const initial = await row();
  assert.equal(initial.indexed, true);
  await index.enqueue(1, job.id);
  assert.deepEqual(await row(), initial);

  await db.campusJob.update({ where: { id: job.id }, data: { description: "Handle network tickets" } });
  await index.enqueue(1, job.id);
  const provider = t.mock.method(Embeddings.prototype, "embed", async () => { throw new Error("Synthetic network outage"); });
  await index.processOne(job.id);
  assert.equal((await row()).attempts, 1);
  const fallback = await send("/live-jobs/hybrid?q=IT+Support", user.cookie).then((response) => response.json());
  assert.equal(fallback.mode, "keyword");
  assert.equal(fallback.listings[0].id, job.id);
  provider.mock.restore();
  await db.$executeRaw`UPDATE job_search.embeddings SET next_attempt = now() WHERE job_id = ${job.id}::uuid`;
  await index.processOne(job.id);
  assert.equal((await row()).attempts, 2);
  assert.equal((await row()).indexed, true);

  await db.campusJob.update({ where: { id: job.id }, data: { description: "First update" } });
  await index.enqueue(1, job.id);
  const original = Embeddings.prototype.embed;
  const change = t.mock.method(Embeddings.prototype, "embed", async function (input) {
    await db.campusJob.update({ where: { id: job.id }, data: { description: "Second update while embedding" } });
    return original.call(this, input);
  });
  await index.processOne(job.id);
  assert.equal((await row()).indexed, false);
  change.mock.restore();
  await backfill();
  assert.equal((await row()).indexed, true);
  Object.defineProperty(embeddings, "version", { value: "fake:rollover:768" });
  await index.enqueue(1, job.id);
  assert.equal((await row()).indexed, false);
  await index.processOne(job.id);
  assert.equal((await row()).model, "fake:rollover:768");
  assert.equal((await row()).indexed, true);

  await db.campusJob.update({ where: { id: job.id }, data: { description: "Update before deletion" } });
  await index.enqueue(1, job.id);
  t.mock.method(Embeddings.prototype, "embed", async function (input) {
    await db.campusJob.delete({ where: { id: job.id } });
    return original.call(this, input);
  });
  await index.processOne(job.id);
  assert.equal(await row(), undefined);
});
