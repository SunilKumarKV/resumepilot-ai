import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AnalysisJobs } from "../dist/analysis/analysis-jobs.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { FakeResumeProvider } from "../dist/analysis/providers.js";
import { estimateCost, readUsage } from "../dist/analysis/usage.js";
import { aggregateMonitoring } from "../dist/analysis/tracked-extraction.js";

async function setup(t, extra = {}) {
  const env = {
    NODE_ENV: "test", AI_PROVIDER: "fake", AI_TIMEOUT_MS: "500", WEB_ORIGIN: "http://localhost:3000",
    MAIL_DRIVER: "disabled", GEMINI_TASK_MODELS: "{}", AI_MODEL_RATES_USD: "{}", ...extra,
  };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  let app;
  try { app = await NestFactory.create(AppModule, { logger: false, abortOnError: false }); }
  finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
  const db = app.get(DatabaseService);
  const jobs = app.get(AnalysisJobs);
  const emails = [];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const origin = await app.getUrl();
  function send(path, method = "GET", body, cookie) {
    return fetch(new URL(path, origin), { method,
      headers: { Origin: env.WEB_ORIGIN, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { "Content-Type": "application/json" }) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
    });
  }
  async function candidate() {
    const email = `usage-${randomUUID()}@example.test`;
    emails.push(email);
    const user = await db.user.create({ data: { email, passwordHash: "synthetic" } });
    return user.id;
  }
  async function resume(userId) {
    return db.resume.create({ data: { userId, fileName: "Synthetic CV.pdf", fileSize: 100,
      extractedText: "Skills: React\nEmail: secret-candidate@example.test" } });
  }
  const enqueue = (record, userId, allowFallback = false) => jobs.enqueue(record.id, userId, {
    provider: env.AI_PROVIDER, consent: true, requestId: randomUUID(), allowFallback,
  });
  return { db, jobs, candidate, resume, send, enqueue };
}

const bill = { input: 2, output: 4, cachedInput: 1 };
const models = { "gemini-synthetic-primary": bill, "gemini-synthetic-fallback": bill };
const sampleUsage = {
  promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 50,
  cachedContentTokenCount: 400, totalTokenCount: 1250,
};

test("estimated cost requires actual input counts and rates, including cached and thinking usage", () => {
  assert.equal(estimateCost("gemini-synthetic-primary", readUsage(null), models), null);
  const usage = readUsage({ usageMetadata: sampleUsage });
  assert.equal(estimateCost("gemini-synthetic-primary", usage, models), 0.0026);
  assert.equal(estimateCost("gemini-synthetic-primary", usage, { "gemini-synthetic-primary": { input: 1, output: 1 } }), null);
  assert.equal(estimateCost("gemini-synthetic-primary", { ...usage, totalTokens: 1300 }, models), null);
  assert.equal(estimateCost("gemini-missing-rate", usage, models), null);
  assert.equal(readUsage({ usageMetadata: { promptTokenCount: "100", candidatesTokenCount: -2 } }).inputTokens, null);
});

test("worker records a call, reuses a validated result, invalidates on edit, and never shares another owner's cache", async (t) => {
  const { db, jobs, candidate, resume, enqueue } = await setup(t);
  const owner = await candidate();
  const record = await resume(owner);
  const provider = t.mock.method(FakeResumeProvider.prototype, "extract");
  const first = await enqueue(record, owner);
  assert.equal(await jobs.processOne(), true);
  const completed = await jobs.status(first.id, owner);
  assert.equal(completed.state, "succeeded");
  assert.deepEqual(completed.usage, { providerCalls: 1, fallbackCalls: 0, totalTokens: null, estimatedUsd: null });
  assert.equal(completed.provenance.model, "fake-v1");
  const attempt = await db.aiProviderAttempt.findFirstOrThrow({ where: { jobId: first.id } });
  assert.equal(attempt.outcome, "succeeded");
  assert.ok(attempt.durationMs >= 0);
  assert.doesNotMatch(JSON.stringify(attempt), /React|secret-candidate/);

  const repeated = await enqueue(record, owner);
  await jobs.processOne();
  assert.equal((await jobs.status(repeated.id, owner)).reused, true);
  assert.equal((await jobs.status(repeated.id, owner)).usage.providerCalls, 0);
  assert.equal(provider.mock.callCount(), 1);

  await db.resumeAnalysis.update({ where: { resumeId: record.id }, data: { editVersion: { increment: 1 } } });
  const revised = await enqueue(record, owner);
  await jobs.processOne();
  assert.equal((await jobs.status(revised.id, owner)).reused, false);
  assert.equal(provider.mock.callCount(), 2);

  const other = await candidate();
  const identical = await resume(other);
  const independent = await enqueue(identical, other);
  await jobs.processOne();
  assert.equal((await jobs.status(independent.id, other)).reused, false);
  assert.equal(provider.mock.callCount(), 3);
  await assert.rejects(jobs.status(first.id, other), (error) => error.getStatus() === 404);
  await db.resume.delete({ where: { id: record.id } });
  assert.equal(await db.aiProviderAttempt.count({ where: { jobId: { in: [first.id, repeated.id, revised.id] } } }), 0);
});

test("Gemini attempts record retry and fallback separately, validate evidence, and emit only aggregate telemetry", async (t) => {
  const base = {
    AI_PROVIDER: "gemini", GEMINI_API_KEY: "synthetic-key", GEMINI_MODEL: "gemini-synthetic-default",
    GEMINI_TASK_MODELS: '{"resume analysis":"gemini-synthetic-primary"}',
    GEMINI_RESUME_FALLBACK_MODEL: "gemini-synthetic-fallback", AI_MODEL_RATES_USD: JSON.stringify(models),
  };
  const { db, jobs, candidate, resume, enqueue } = await setup(t, base);
  const owner = await candidate();
  const record = await resume(owner);
  let primaryFails = true;
  let invalidOutput = false;
  const requests = [];
  const monitoring = [];
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    if (url.hostname === "monitor.example.test") {
      monitoring.push(options.body);
      return new Response(null, { status: 204 });
    }
    if (url.hostname !== "generativelanguage.googleapis.com") return originalFetch(input, options);
    const model = url.pathname.split("/").at(-1).split(":")[0];
    requests.push({ model, body: options.body });
    if (model === "gemini-synthetic-primary" && primaryFails) return new Response("private diagnostic", { status: 503 });
    const extraction = invalidOutput ? { skills: [] } : {
      schemaVersion: 1, skills: [
        { name: "React", details: null, sourceExcerpt: "Skills: React" },
        { name: "Invented secret claim", details: null, sourceExcerpt: "Skills: fabricated" },
      ], education: [], projects: [], internships: [], workExperience: [], certifications: [],
    };
    return Response.json({ usageMetadata: sampleUsage, candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(extraction) }] } }] });
  });

  const deniedFallback = await enqueue(record, owner);
  await jobs.processOne();
  assert.equal((await jobs.status(deniedFallback.id, owner)).state, "queued");
  assert.deepEqual(requests.map(({ model }) => model), ["gemini-synthetic-primary"]);
  primaryFails = false;
  await db.resumeAnalysisJob.update({ where: { id: deniedFallback.id }, data: { availableAt: new Date(0) } });
  await jobs.processOne();
  const recovered = await jobs.status(deniedFallback.id, owner);
  assert.equal(recovered.state, "succeeded");
  assert.equal(recovered.usage.providerCalls, 2);
  assert.equal(recovered.usage.estimatedUsd, null);
  assert.equal((await db.aiProviderAttempt.count({ where: { jobId: deniedFallback.id, claim: 2, estimatedUsd: 0.0026, unsupported: 1 } })), 1);
  assert.equal((await db.resumeAnalysis.findUniqueOrThrow({ where: { resumeId: record.id } })).extraction.skills.length, 1);

  primaryFails = true;
  const consented = await enqueue(record, owner, true);
  await jobs.processOne();
  const result = await jobs.status(consented.id, owner);
  assert.equal(result.provenance.model, "gemini-synthetic-fallback");
  assert.equal(result.usage.fallbackCalls, 1);
  assert.equal(result.reused, false);
  assert.equal(requests.at(-1).body, requests.at(-2).body);
  assert.doesNotMatch(requests.at(-1).body, /secret-candidate|synthetic-key/);

  primaryFails = false;
  invalidOutput = true;
  await db.resumeAnalysis.update({ where: { resumeId: record.id }, data: { editVersion: { increment: 1 } } });
  const invalid = await enqueue(record, owner, true);
  await jobs.processOne();
  const failed = await jobs.status(invalid.id, owner);
  assert.equal(failed.failure, "invalid_response");
  assert.equal(failed.usage.providerCalls, 1);
  assert.equal(failed.usage.fallbackCalls, 0);

  const old = process.env.ERROR_MONITOR_URL;
  process.env.ERROR_MONITOR_URL = "https://monitor.example.test/events";
  try { await jobs.cleanup(); }
  finally { if (old === undefined) delete process.env.ERROR_MONITOR_URL; else process.env.ERROR_MONITOR_URL = old; }
  assert.equal(monitoring.length, 1);
  assert.match(monitoring[0], /"unsupported":2/);
  assert.match(monitoring[0], /"invalid":1/);
  assert.doesNotMatch(monitoring[0], /React|secret|synthetic-key|synthetic-primary|private diagnostic|jobId/);

  const forged = aggregateMonitoring({ attempts: 0, succeeded: 0, failures: 0, invalid: 0, unsupported: 0,
    totalDurationMs: 0, maxDurationMs: 0, cacheHits: 0, prompt: "private prompt", resumeText: "private resume" });
  assert.doesNotMatch(JSON.stringify(forged), /private (prompt|resume)/);
});

test("changing a configured model blocks a stale queued call and invalidates a prior result", async (t) => {
  const original = await setup(t, { AI_PROVIDER: "gemini", GEMINI_API_KEY: "synthetic-key", GEMINI_MODEL: "gemini-synthetic-a" });
  const changed = await setup(t, { AI_PROVIDER: "gemini", GEMINI_API_KEY: "synthetic-key", GEMINI_MODEL: "gemini-synthetic-b" });
  const owner = await original.candidate();
  const record = await original.resume(owner);
  const modelsCalled = [];
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    if (url.hostname !== "generativelanguage.googleapis.com") return originalFetch(input, options);
    modelsCalled.push(url.pathname.split("/").at(-1).split(":")[0]);
    const extraction = { schemaVersion: 1, skills: [], education: [], projects: [], internships: [], workExperience: [], certifications: [] };
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(extraction) }] } }] });
  });
  const first = await original.enqueue(record, owner);
  await original.jobs.processOne();
  assert.equal((await original.jobs.status(first.id, owner)).state, "succeeded");
  const stale = await original.enqueue(record, owner);
  await changed.jobs.processOne();
  assert.equal((await changed.jobs.status(stale.id, owner)).failure, "provider_changed");
  assert.deepEqual(modelsCalled, ["gemini-synthetic-a"]);
  const next = await changed.enqueue(record, owner);
  await changed.jobs.processOne();
  assert.equal((await changed.jobs.status(next.id, owner)).reused, false);
  assert.deepEqual(modelsCalled, ["gemini-synthetic-a", "gemini-synthetic-b"]);
});
