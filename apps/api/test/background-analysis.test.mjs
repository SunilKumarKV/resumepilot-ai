import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
// These cases drive the same local queue explicitly. Keep their workers sequential.
import "./ai-usage.cases.mjs";
import "./billing.cases.mjs";
import "./workflows.cases.mjs";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { configureApi } from "../dist/openapi/versioning.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { AttemptLimit } from "../dist/accounts/attempt-limit.js";
import { FakeResumeProvider } from "../dist/analysis/providers.js";
import { AnalysisJobs } from "../dist/analysis/analysis-jobs.js";

async function setup(t, { shared = false } = {}) {
  const settings = { NODE_ENV: "test", WEB_ORIGIN: "http://localhost:3000", AI_PROVIDER: "fake",
    RATE_LIMIT_BACKEND: shared ? "postgres" : "memory", TRUSTED_PROXY_HOPS: shared ? "1" : "0",
    TRUSTED_PROXY_CIDRS: shared ? "127.0.0.0/8" : "", AI_TIMEOUT_MS: "150" };
  const saved = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
  Object.assign(process.env, settings);
  let app;
  try { app = await NestFactory.create(AppModule, { logger: false, abortOnError: false }); }
  finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
  const db = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try { if (emails.length) await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  configureApi(app);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
  function send(path, { method = "GET", cookie, body, requestOrigin = settings.WEB_ORIGIN, forwarded } = {}) {
    const headers = new Headers({ Origin: requestOrigin || origin });
    if (cookie) headers.set("Cookie", cookie);
    if (forwarded) headers.set("X-Forwarded-For", forwarded);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  }
  async function candidate() {
    const email = `async-${randomUUID()}@example.test`;
    emails.push(email);
    const auth = { email, password: "Synthetic-Async-31" };
    assert.equal((await send("/v1/auth/register", { method: "POST", body: { ...auth, displayName: "Candidate" } })).status, 201);
    const signed = await send("/auth/login", { method: "POST", body: auth });
    assert.equal(signed.status, 200);
    return { id: (await signed.json()).id, cookie: signed.headers.get("set-cookie").split(";")[0] };
  }
  return { db, send, candidate, worker: app.get(AnalysisJobs), limiter: app.get(AttemptLimit) };
}

async function uploadFixture(db, user) {
  return db.resume.create({ data: { userId: user.id, fileName: "Synthetic.pdf", fileSize: 20,
    extractedText: "Skills: SQL, React\nEmail: test@example.test" } });
}

const post = (body, cookie) => ({ method: "POST", cookie, body });
const input = () => ({ consent: true, provider: "fake", requestId: randomUUID() });
const enqueue = (send, resume, user, body = input()) => send(`/v1/resumes/${resume.id}/analysis/jobs`, post(body, user.cookie));

test("v1 and compatibility routes share session guards and publish public/authenticated OpenAPI operations", async (t) => {
  const { send, candidate } = await setup(t);
  assert.deepEqual(await (await send("/v1/health")).json(), await (await send("/health")).json());
  assert.equal((await send("/v2/health")).status, 404);
  assert.equal((await send("/v1/auth/me")).status, 401);
  const user = await candidate();
  const session = { cookie: user.cookie };
  assert.deepEqual(await (await send("/v1/auth/me", session)).json(), await (await send("/auth/me", session)).json());
  const spec = await (await send("/v1/openapi.json")).json();
  assert.equal(spec.servers[0].url, "/v1");
  assert.deepEqual(spec.paths["/health"].get.security, []);
  assert.ok(spec.paths["/auth/me"].get.security.length);
  assert.ok(spec.paths["/resumes"].post.requestBody.content["multipart/form-data"]);
  assert.match(spec.paths["/resumes"].post.requestBody.description, /5242880/);
  assert.ok(spec.paths["/resumes/{id}/analysis/jobs"].post.responses["202"]);
  assert.ok(spec.paths["/analysis-jobs/{id}"].get.responses["404"]);
});

test("PostgreSQL shares auth and AI budgets across instances and fails closed on protected writes", async (t) => {
  const first = await setup(t, { shared: true });
  const second = await setup(t, { shared: true });
  const email = `rate-${randomUUID()}@example.test`;
  const payload = { email, password: "Synthetic-wrong-password" };
  const caller = { ...post(payload), forwarded: "198.51.100.9, 203.0.113.12" };
  for (let i = 0; i < 5; i++) {
    assert.equal((await (i % 2 ? first : second).send("/v1/auth/login", caller)).status, 401);
  }
  const denied = await first.send("/auth/login", caller);
  assert.equal(denied.status, 429);
  assert.ok(Number(denied.headers.get("retry-after")) >= 1);
  assert.equal(first.limiter.ip({ socket: { remoteAddress: "127.0.0.1" }, headers: { "x-forwarded-for": caller.forwarded } }), "203.0.113.12");
  assert.equal(first.limiter.ip({ socket: { remoteAddress: "192.0.2.9" }, headers: { "x-forwarded-for": caller.forwarded } }), "192.0.2.9");
  const { id } = await first.candidate();
  await first.limiter.generation(id);
  await second.limiter.generation(id);
  await first.limiter.generation(id);
  await assert.rejects(second.limiter.generation(id), (error) => error.getStatus() === 429);
  const charge = AttemptLimit.prototype.charge;
  const outage = t.mock.method(AttemptLimit.prototype, "charge", function (...args) {
    if (this === second.limiter) throw new Error("Synthetic limiter storage failure");
    return charge.apply(this, args);
  });
  const rejected = await second.send("/auth/register", post({ ...payload, displayName: "Candidate" }));
  assert.equal(rejected.status, 503);
  assert.equal(rejected.headers.get("retry-after"), "5");
  assert.equal(await first.db.user.count({ where: { email } }), 0);
  assert.ok(outage.mock.callCount() > 0);
  assert.equal((await second.send("/v1/health")).status, 200);
});

test("jobs are idempotent, private, and recover abandoned work without duplicate extraction", async (t) => {
  const first = await setup(t);
  const second = await setup(t);
  const owner = await first.candidate();
  const stranger = await first.candidate();
  const resume = await uploadFixture(first.db, owner);
  const body = input();
  const replies = await Promise.all([enqueue(first.send, resume, owner, body), enqueue(second.send, resume, owner, body)]);
  assert.deepEqual(replies.map(({ status }) => status), [202, 202]);
  const [job, duplicate] = await Promise.all(replies.map((response) => response.json()));
  assert.equal(job.id, duplicate.id);
  assert.equal((await enqueue(first.send, resume, owner)).status, 409);
  assert.equal((await enqueue(first.send, resume, stranger)).status, 404);
  assert.equal((await first.send(`/v1/analysis-jobs/${job.id}`, { cookie: stranger.cookie })).status, 404);
  assert.equal((await first.send(`/v1/resumes/${resume.id}/analysis/jobs/latest`, { cookie: stranger.cookie })).status, 404);

  await first.db.resumeAnalysisJob.update({ where: { id: job.id }, data: {
    state: "running", attempts: 1, leaseUntil: new Date(0), leaseToken: randomUUID(),
  } });
  const provider = t.mock.method(FakeResumeProvider.prototype, "extract");
  assert.deepEqual((await Promise.all([first.worker.processOne(), second.worker.processOne()])).sort(), [false, true]);
  assert.equal(provider.mock.callCount(), 1);
  assert.doesNotMatch(provider.mock.calls[0].arguments[0], /example.test/);
  const status = await second.send(`/v1/analysis-jobs/${job.id}`, { cookie: owner.cookie });
  assert.equal(status.headers.get("cache-control"), "private, no-store");
  assert.match(JSON.stringify(await status.json()), /succeeded/);
  const result = await (await first.send(`/resumes/${resume.id}/analysis`, { cookie: owner.cookie })).json();
  assert.equal(result.profile.skills[0].name, "SQL");
});

test("timeouts retry with a bounded budget, and edits and deletions fence worker results", async (t) => {
  const { db, send, candidate, worker } = await setup(t);
  const owner = await candidate();
  const resume = await uploadFixture(db, owner);
  const timeoutJob = await (await enqueue(send, resume, owner)).json();
  const provider = t.mock.method(FakeResumeProvider.prototype, "extract", () => new Promise(() => {}));
  for (let attempt = 1; attempt <= 3; attempt++) {
    await worker.processOne();
    const stored = await db.resumeAnalysisJob.findUniqueOrThrow({ where: { id: timeoutJob.id } });
    assert.equal(stored.attempts, attempt);
    assert.equal(stored.state, attempt === 3 ? "failed" : "queued");
    if (attempt < 3) await db.resumeAnalysisJob.update({ where: { id: timeoutJob.id }, data: { availableAt: new Date(0) } });
    else assert.equal(stored.failure, "provider_timeout");
  }
  assert.equal(provider.mock.callCount(), 3);

  for (const action of ["edit", "delete"]) {
    const job = await (await enqueue(send, resume, owner)).json();
    assert.ok(job.id);
    const ready = Promise.withResolvers();
    const released = Promise.withResolvers();
    provider.mock.mockImplementation(() => { ready.resolve(); return released.promise; });
    const processing = worker.processOne();
    await Promise.race([ready.promise, processing.then(() => assert.fail("Provider was not reached"))]);
    if (action === "edit") {
      await db.resumeAnalysis.update({ where: { resumeId: resume.id }, data: { editVersion: { increment: 1 } } });
    } else {
      assert.equal((await send(`/v1/resumes/${resume.id}`, { method: "DELETE", cookie: owner.cookie, requestOrigin: "http://localhost:3000" })).status, 204);
    }
    released.resolve({ schemaVersion: 1, skills: [], education: [], projects: [], internships: [], workExperience: [], certifications: [] });
    await processing;
    if (action === "edit") {
      assert.equal((await db.resumeAnalysisJob.findUniqueOrThrow({ where: { id: job.id } })).failure, "source_changed");
      assert.equal((await db.resumeAnalysis.findUniqueOrThrow({ where: { resumeId: resume.id } })).extractedAt, null);
    } else {
      assert.equal(await db.resumeAnalysisJob.count({ where: { id: job.id } }), 0);
    }
  }
});
