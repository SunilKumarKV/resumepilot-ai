import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import test from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { analysisWorkerHealth, recordWorkerHeartbeat } from "../dist/analysis/worker-health.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "http://localhost:3000";
const run = promisify(execFile);

async function until(check, message) {
  const deadline = Date.now() + 15_000;
  do {
    if (await check()) return;
    await delay(100);
  } while (Date.now() < deadline);
  assert.fail(message);
}

test("stopped analysis worker is unhealthy while the API stays ready; restart drains one charged job", async (t) => {
  const database = new URL(process.env.DATABASE_URL);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(database.hostname), "Use a disposable loopback database");
  const revision = randomBytes(20).toString("hex");
  const config = {
    NODE_ENV: "test", WEB_ORIGIN: origin, AI_PROVIDER: "fake", JOB_EMBEDDINGS: "disabled", BILLING_MODE: "disabled",
    MAIL_DRIVER: "disabled", UPLOAD_SCAN_REQUIRED: "true", CLAMD_HOST: undefined, ERROR_MONITOR_URL: "",
    RENDER_GIT_COMMIT: revision, WORKER_HEARTBEAT_MAX_AGE_SECONDS: "2", ANALYSIS_QUEUE_MAX_AGE_SECONDS: "1",
  };
  const saved = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  function apply(values) {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  apply(config);
  t.after(() => apply(saved));
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const email = `worker-ops-${randomUUID()}@example.test`;
  let child;
  function startWorker() {
    child = spawn(process.execPath, ["dist/analysis/run-worker.js"], { cwd: root, env: process.env, stdio: "ignore" });
  }
  async function stopWorker() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 4_000);
    try { await exited; } finally { clearTimeout(timer); }
  }
  t.after(async () => {
    try {
      await stopWorker();
      await db.user.deleteMany({ where: { email } });
      await db.operationsFlag.deleteMany({ where: { key: `worker:analysis:${revision.slice(0, 24)}` } });
    } finally {
      await app.close();
    }
  });

  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const request = (path, options) => fetch(base + path, { ...options, signal: AbortSignal.timeout(5_000) });
  const credential = { email, password: "Synthetic-Worker-Ops-2026" };
  const post = (path, body, cookie) => request(path, { method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) }, body: JSON.stringify(body) });
  assert.equal((await post("/auth/register", { ...credential, displayName: "Worker fixture" })).status, 201);
  const login = await post("/auth/login", credential);
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const { id: userId } = await login.json();

  const form = new FormData();
  form.set("file", new Blob([Buffer.from("%PDF-1.7\nSynthetic test")], { type: "application/pdf" }), "fixture.pdf");
  const upload = await request("/resumes", { method: "POST", headers: { Origin: origin, Cookie: cookie }, body: form });
  assert.equal(upload.status, 503);
  assert.equal((await upload.json()).code, "scanner_unavailable");
  assert.equal(await db.resume.count({ where: { userId } }), 0);

  startWorker();
  await until(async () => (await request("/ready/worker")).ok, "Worker did not report its initial heartbeat");
  await stopWorker();
  const resume = await db.resume.create({ data: {
    userId, fileName: "Worker resume.pdf", fileSize: 100, extractedText: "Skills: JavaScript",
  } });
  const path = `/resumes/${resume.id}/analysis/jobs`;
  const input = { provider: "fake", consent: true, requestId: randomUUID() };
  const first = await post(path, input, cookie);
  assert.equal(first.status, 202);
  const { id } = await first.json();
  assert.equal((await (await post(path, input, cookie)).json()).id, id);
  await until(async () => {
    const health = await analysisWorkerHealth(db);
    return health.issues.includes("heartbeat_missing_or_stale") && health.issues.includes("queue_delayed");
  }, "Stopped worker did not surface the delayed queue");
  assert.equal((await request("/health")).status, 200);
  assert.equal((await request("/ready")).status, 200);
  const workerStatus = await request("/ready/worker");
  assert.equal(workerStatus.status, 503);
  assert.deepEqual(await workerStatus.json(), { status: "unavailable" });
  await assert.rejects(run(process.execPath, ["dist/analysis/check-worker.js"], {
    cwd: root, timeout: 10_000, env: { ...process.env, ANALYSIS_WORKER_MONITOR_ENABLED: "true" },
  }), (error) => {
    assert.equal(error.code, 1);
    const event = JSON.parse(error.stdout);
    assert.equal(event.event, "analysis_worker_check");
    assert.ok(event.issues.includes("queue_delayed"));
    assert.ok(!error.stdout.includes(email) && !error.stdout.includes(resume.id));
    return true;
  });

  const restarted = performance.now();
  startWorker();
  await until(async () => (await db.resumeAnalysisJob.findUnique({ where: { id } }))?.state === "succeeded",
    "Restarted worker did not complete the queued job");
  await until(async () => (await request("/ready/worker")).ok, "Restarted worker did not recover readiness");
  assert.equal((await (await post(path, input, cookie)).json()).id, id);
  assert.equal(await db.resumeAnalysisJob.count({ where: { resumeId: resume.id } }), 1);
  const result = await db.resumeAnalysis.findUniqueOrThrow({ where: { resumeId: resume.id } });
  assert.ok(result.extraction);
  assert.equal(await db.aiProviderAttempt.count({ where: { jobId: id } }), 1);
  assert.equal((await db.aiAllowance.aggregate({ where: { userId }, _sum: { used: true } }))._sum.used, 1);
  t.diagnostic(`Queue recovered in ${Math.round(performance.now() - restarted)} ms after spawning the worker.`);
});

test("worker health uses the deployed revision key, and failure counts do not include historical failures", async () => {
  const now = new Date("2026-12-30T12:00:00Z");
  const revision = "a".repeat(40);
  let key;
  const db = {
    operationsFlag: {
      upsert: async (change) => { key = change.where.key; },
      findUnique: async ({ where }) => where.key === key ? { updatedAt: now } : null,
    },
    resumeAnalysisJob: {
      count: async ({ where }) => {
        if (where.state === "failed") {
          assert.equal(where.finishedAt.gte.toISOString(), "2026-12-30T11:50:00.000Z");
          return 2;
        }
        return 0;
      },
      findFirst: async () => null,
    },
  };
  await recordWorkerHeartbeat(db, now, { RENDER_GIT_COMMIT: revision });
  assert.equal((await analysisWorkerHealth(db, now, { RENDER_GIT_COMMIT: revision })).recentFailures, 2);
  assert.equal((await analysisWorkerHealth(db, now, { RENDER_GIT_COMMIT: revision })).status, "ready");
  assert.deepEqual((await analysisWorkerHealth(db, now, { RENDER_GIT_COMMIT: "b".repeat(40) })).issues, ["heartbeat_missing_or_stale"]);
});
