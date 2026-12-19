import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { RequestMetrics } from "../dist/admin/request-metrics.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { configureApi } from "../dist/openapi/versioning.js";

test("platform operations enforce access, transactional account changes, audited controls and private aggregates", async (t) => {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const metrics = app.get(RequestMetrics);
  const origin = app.get((await import("../dist/config/environment.js")).API_ENVIRONMENT).WEB_ORIGIN;
  const ids = [];
  const oldFlag = await db.operationsFlag.findUnique({ where: { key: "candidateFeedback" } });
  // Keep the historical fixture inside the worker's seven-day retention window.
  const now = Date.now();
  const fixtureDate = new Date(now - 2 * 86_400_000);
  const fixtureDay = fixtureDate.toISOString().slice(0, 10);
  const emptyDay = new Date(now - 3 * 86_400_000).toISOString().slice(0, 10);
  const evaluationIds = [];
  const billingReference = randomUUID();
  let cell;
  t.after(async () => {
    try {
      await db.billingEvent.deleteMany({ where: { provider: "stripe", reference: billingReference } });
      await db.operationsAudit.deleteMany({ where: { actorId: { in: ids } } });
      await db.aiEvaluationRun.deleteMany({ where: { id: { in: evaluationIds } } });
      if (cell) await db.placementCell.delete({ where: { id: cell.id } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
      if (oldFlag) await db.operationsFlag.upsert({ where: { key: oldFlag.key }, create: oldFlag, update: oldFlag });
      else await db.operationsFlag.deleteMany({ where: { key: "candidateFeedback" } });
    } finally { await app.close(); }
  });
  configureApi(app);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  function send(path, { method = "GET", cookie, data, requestOrigin = origin } = {}) {
    return fetch(base + path, { method, headers: {
      Origin: requestOrigin, ...(cookie && { Cookie: cookie }),
      ...(data && { "Content-Type": "application/json" }),
    }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(8000) });
  }

  async function candidate() {
    const credentials = { email: `ops-${randomUUID()}@example.test`, password: "Synthetic-Operations-35" };
    assert.equal((await send("/auth/register", { method: "POST", data: { ...credentials, displayName: "Operations fixture" } })).status, 201);
    const response = await send("/auth/login", { method: "POST", data: credentials });
    assert.equal(response.status, 200);
    const { id } = await response.json();
    ids.push(id);
    return { id, credentials, cookie: response.headers.get("set-cookie").split(";")[0] };
  }

  const admin = await candidate();
  const candidateA = await candidate();
  const coordinator = await candidate();
  const formerAdmins = await db.user.count({ where: { platformAdmin: true, suspendedAt: null } });
  await db.user.update({ where: { id: admin.id }, data: { platformAdmin: true } });
  cell = await db.placementCell.create({ data: { name: "Operations test campus", slug: `ops-${randomUUID()}` } });
  await db.placementMembership.create({ data: { cellId: cell.id, userId: coordinator.id, role: "coordinator" } });
  for (const path of ["/admin/access", "/v1/admin/accounts", "/admin/metrics", "/admin/feedback", "/admin/configuration", "/admin/audit", "/admin/health"]) {
    assert.equal((await send(path)).status, 401);
    for (const person of [candidateA, coordinator]) assert.equal((await send(path, person)).status, 403);
  }
  const directory = await send("/admin/accounts?page=1", admin);
  assert.equal(directory.status, 200);
  assert.match(directory.headers.get("cache-control"), /no-store/);
  assert.ok((await directory.json()).items.every((account) => !Object.hasOwn(account, "passwordHash")));

  const setAccount = (target, suspended, actor = admin) => send(`/admin/accounts/${target.id}`, {
    ...actor, method: "PATCH", data: { suspended, reason: suspended ? "security_review" : "resolved_review" },
  });
  assert.equal((await setAccount(candidateA, true, coordinator)).status, 403);
  if (!formerAdmins) {
    assert.equal((await setAccount(admin, true)).status, 409);
    assert.equal((await send("/account", { ...admin, method: "DELETE", data: { currentPassword: admin.credentials.password } })).status, 409);
  }
  assert.equal((await setAccount(candidateA, true)).status, 200);
  assert.equal((await setAccount(candidateA, true)).status, 200);
  assert.equal(await db.operationsAudit.count({ where: { target: candidateA.id, action: "account_suspended" } }), 1);
  assert.equal(await db.session.count({ where: { userId: candidateA.id } }), 0);
  assert.equal((await send("/auth/me", candidateA)).status, 401);
  assert.equal((await send("/auth/login", { method: "POST", data: candidateA.credentials })).status, 401);
  assert.equal((await setAccount(candidateA, false)).status, 200);
  const signed = await send("/auth/login", { method: "POST", data: candidateA.credentials });
  assert.equal(signed.status, 200);
  candidateA.cookie = signed.headers.get("set-cookie").split(";")[0];

  const setFlag = (enabled, requestOrigin) => send("/v1/admin/flags/candidateFeedback", {
    ...admin, method: "PATCH", data: { enabled }, requestOrigin,
  });
  assert.equal((await setFlag(false, "https://unexpected.example.test")).status, 403);
  assert.equal((await setFlag(false)).status, 204);
  const feedbackContent = "Synthetic feedback with private details: private@example.test";
  const submit = () => send("/feedback", { ...candidateA, method: "POST", data: { content: feedbackContent } });
  assert.equal((await submit()).status, 409);
  assert.equal((await setFlag(true)).status, 204);
  assert.equal((await submit()).status, 204);
  const entry = await db.candidateFeedback.findFirstOrThrow({ where: { userId: candidateA.id } });
  assert.equal((await send(`/admin/feedback/${entry.id}`, { ...admin, method: "PATCH", data: { state: "resolved" } })).status, 204);
  assert.equal((await db.candidateFeedback.findUnique({ where: { id: entry.id } })).state, "resolved");
  await db.billingEvent.create({ data: {
    provider: "stripe", reference: billingReference, category: "reconciliation_unavailable", finishedAt: new Date(),
  } });
  const retry = `/admin/subscriptions/events/stripe/${billingReference}/retry`;
  assert.equal((await send(retry, { ...candidateA, method: "POST" })).status, 403);
  assert.equal((await send(retry, { ...admin, method: "POST" })).status, 204);
  assert.equal(await db.operationsAudit.count({ where: { actorId: admin.id, action: "billing_reconciliation_retry" } }), 1);
  const audit = await db.operationsAudit.findMany({ where: { actorId: admin.id } });
  assert.ok(audit.some((event) => event.action === "feature_flag_changed" && event.detail.to === true));
  assert.ok(audit.some((event) => event.action === "account_reinstated" && event.detail.reason === "resolved_review"));
  assert.doesNotMatch(JSON.stringify(audit), /private@example|Synthetic feedback/);

  const resume = await db.resume.create({ data: {
    userId: candidateA.id, fileName: "private-file.pdf", extractedText: "Private resume text", fileSize: 1, createdAt: fixtureDate,
  } });
  const job = await db.resumeAnalysisJob.create({ data: {
    resumeId: resume.id, requestId: randomUUID(), provider: "fake", editVersion: 0, generationVersion: 0,
    state: "failed", attempts: 2, failure: "unknown_private@example.test", createdAt: fixtureDate, finishedAt: fixtureDate,
  } });
  for (const claim of [1, 2]) {
    await db.aiProviderAttempt.create({ data: {
      jobId: job.id, claim, task: "resume analysis", provider: "fake", model: "fake-v1",
      promptVersion: "resume-extraction.v1", outcome: "failed", durationMs: claim * 100,
      totalTokens: claim === 1 ? 20 : null, estimatedUsd: claim === 1 ? "0.012" : null, createdAt: fixtureDate,
    } });
  }
  const evaluation = await db.aiEvaluationRun.create({ data: {
    task: "resume analysis", model: "fake-v1", promptVersion: "resume-extraction.v1", passed: true,
    successfulFixtures: 2, totalFixtures: 2, createdAt: fixtureDate,
  } });
  evaluationIds.push(evaluation.id);
  const response = await send(`/admin/metrics?from=${fixtureDay}&to=${fixtureDay}&task=resume%20analysis`, admin);
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.deepEqual(report.ai, { calls: 2, measuredLatencyCalls: 2, meanMs: 150, knownTokens: 20,
    unknownUsage: 1, knownUsd: "0.012", unknownCost: 1, unsupported: 0 });
  assert.equal(report.api, null);
  assert.equal(report.activity, null);
  assert.equal(report.jobs[0]._count._all, 1);
  assert.equal(report.failures[0].category, "unknown");
  assert.equal(report.evaluations[0].id, evaluation.id);
  assert.doesNotMatch(JSON.stringify(report), /private@example|private-file|Private resume text|resumeId/);
  const empty = await send(`/admin/metrics?from=${emptyDay}&to=${emptyDay}`, admin).then((res) => res.json());
  assert.equal(empty.ai.calls, 0);
  assert.equal(empty.ai.knownUsd, null);
  assert.equal(empty.api, null);
  assert.deepEqual(empty.evaluations, []);
  assert.equal(empty.activity.resumes, 0);
  assert.equal((await send("/admin/metrics?from=2020-01-01&to=2020-04-08", admin)).status, 400);

  for (const statusCode of [200, 403, 503]) {
    const finished = new EventEmitter();
    finished.statusCode = statusCode;
    finished.req = { url: "/secret?token=sensitive", headers: { cookie: "secret" } };
    metrics.observe(finished);
    finished.emit("finish");
  }
  await metrics.flush();
  const recorded = await send("/admin/metrics", admin).then((res) => res.json());
  assert.ok(recorded.api.requests >= 3);
  assert.ok(recorded.api.clientErrors >= 1 && recorded.api.serverErrors >= 1);
  assert.doesNotMatch(JSON.stringify(recorded.api), /token|secret|cookie/);
  assert.equal((await send("/account", { ...candidateA, method: "DELETE", data: { currentPassword: candidateA.credentials.password } })).status, 204);
  assert.equal(await db.candidateFeedback.count({ where: { id: entry.id } }), 0);
});
