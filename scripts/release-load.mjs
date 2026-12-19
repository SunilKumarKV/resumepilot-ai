import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "postgresql://localhost");
if (!["127.0.0.1", "localhost"].includes(databaseUrl.hostname) || !/^\/rp37_load(?:_[a-z0-9]+)?$/.test(databaseUrl.pathname) ||
    !["postgres:", "postgresql:"].includes(databaseUrl.protocol) || databaseUrl.search || databaseUrl.hash) {
  throw new Error("Use a fresh loopback PostgreSQL database named rp37_load or rp37_load_<suffix>.");
}

const apiDir = fileURLToPath(new URL("../apps/api/", import.meta.url));
const origin = "http://127.0.0.1:44137";
const sensitiveMarker = "RELEASE37_SYNTHETIC_PRIVATE_RESUME";
const password = randomBytes(20).toString("base64url");
const env = { ...process.env, DATABASE_URL: databaseUrl.href, API_PORT: "44137", WEB_ORIGIN: origin, NODE_ENV: "test",
  AI_PROVIDER: "fake", JOB_EMBEDDINGS: "disabled", BILLING_MODE: "disabled", MAIL_DRIVER: "disabled",
  AI_FREE_MONTHLY: "30", RATE_LIMIT_BACKEND: "postgres", TRUSTED_PROXY_HOPS: "0", TRUSTED_PROXY_CIDRS: "",
  ERROR_MONITOR_URL: "" };
delete env.NODE_OPTIONS;
delete env.NODE_V8_COVERAGE;
const database = await import("../apps/api/dist/database/database.module.js");
const db = new database.DatabaseService({ DATABASE_URL: databaseUrl.href });
const children = new Set();
const logs = [];
const secrets = [password, sensitiveMarker, databaseUrl.password].filter(Boolean);

function launch(args) {
  const child = spawn(process.execPath, args, { cwd: apiDir, env, stdio: ["ignore", "pipe", "pipe"] });
  children.add(child);
  child.on("exit", () => children.delete(child));
  child.on("error", () => children.delete(child));
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => logs.push(chunk.toString()));
  return child;
}

async function stop(child, signal = "SIGTERM") {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill(signal);
  const timer = setTimeout(() => child.kill("SIGKILL"), 4000);
  try { await exited; } finally { clearTimeout(timer); }
}

async function until(check, timeout = 10_000) {
  const deadline = performance.now() + timeout;
  do {
    const value = await check();
    if (value) return value;
    await wait(100);
  } while (performance.now() < deadline);
  throw new Error("Timed out waiting for the local API or worker.");
}

async function request(operation, path, { cookie, body, bag } = {}) {
  const start = performance.now();
  let status = 0;
  try {
    const response = await fetch(origin + path, {
      method: body === undefined ? "GET" : "POST", signal: AbortSignal.timeout(3000),
      headers: { Origin: origin, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    status = response.status;
    const data = await response.json().catch(() => null);
    return { status, data, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  } catch {
    return { status: 0, data: null };
  } finally {
    bag?.push({ operation, status, ms: performance.now() - start });
  }
}

async function account() {
  const email = `release-load-${randomUUID()}@example.test`;
  assert.equal((await request("setup", "/auth/register", { body: { email, password, displayName: "Synthetic release load" } })).status, 201);
  const signed = await request("setup", "/auth/login", { body: { email, password } });
  assert.equal(signed.status, 200);
  assert.ok(signed.cookie);
  secrets.push(signed.cookie.split("=")[1]);
  return { id: signed.data.id, cookie: signed.cookie };
}

async function resume(owner) {
  return db.resume.create({ data: { userId: owner.id, fileName: "Synthetic release load.pdf", fileSize: 80,
    extractedText: `Skills: SQL, Python\nProject: ${sensitiveMarker}` }, select: { id: true } });
}

function enqueue(client, bag) {
  return request("enqueue", `/resumes/${client.resume.id}/analysis/jobs`, {
    cookie: client.owner.cookie, body: { requestId: client.requestId, provider: "fake", consent: true }, bag,
  });
}

function aggregate(samples) {
  return Object.fromEntries(["search", "dashboard", "enqueue", "status"].map((operation) => {
    const rows = samples.filter((row) => row.operation === operation);
    const successful = rows.filter(({ status }) => status >= 200 && status < 300).map(({ ms }) => ms).sort((a, b) => a - b);
    return [operation, { requests: rows.length, p95Ms: successful.length ? Math.round(successful[Math.ceil(successful.length * 0.95) - 1]) : null,
      limited: rows.filter(({ status }) => status === 429).length }];
  }));
}

async function phase(clients, durationMs, pacingMs) {
  const samples = [];
  const stopAt = performance.now() + durationMs;
  const jobs = await Promise.all(clients.map(async (client) => {
    const submission = await enqueue(client, samples);
    const replay = submission.status === 202 ? await enqueue(client, samples) : null;
    const id = submission.status === 202 && replay?.status === 202 && replay.data?.id === submission.data?.id ? submission.data.id : null;
    let step = 0;
    while (performance.now() < stopAt) {
      const op = step++ % 3;
      if (op === 0) await request("search", "/live-jobs?q=analyst", { cookie: client.owner.cookie, bag: samples });
      else if (op === 1 || !id) await request("dashboard", "/dashboard/summary", { cookie: client.owner.cookie, bag: samples });
      else await request("status", `/analysis-jobs/${id}`, { cookie: client.owner.cookie, bag: samples });
      await wait(pacingMs);
    }
    return id;
  }));
  const unexpected = samples.filter(({ status }) => (status < 200 || status >= 300) && status !== 429);
  return {
    jobs, report: { concurrency: clients.length, durationMs, pacingMs, requests: samples.length,
      metrics: aggregate(samples), unexpected: unexpected.length, unexpectedRate: unexpected.length / samples.length,
      unexpectedStatuses: Object.fromEntries([...new Set(unexpected.map(({ status }) => status))]
        .map((status) => [status, unexpected.filter((row) => row.status === status).length])),
    },
  };
}

try {
  assert.equal(await db.user.count(), 0, "Database must contain no users before running.");
  assert.equal(await db.campusJob.count(), 0, "Database must contain no live listings before running.");
  assert.equal((await request("setup", "/health")).status, 0, "Local API port 44137 must be unused.");
  const api = launch(["dist/main.js"]);
  await until(async () => (await request("setup", "/ready")).status === 200);
  assert.equal(api.exitCode, null);
  // A representative shared listing set, grouped by role and skill rather than by candidate.
  await db.campusJob.createMany({ data: Array.from({ length: 500 }, (_, index) => ({
    status: "published", provider: "release-load-fixture", externalId: String(index),
    title: index % 3 === 0 ? `Synthetic Data Analyst ${index}` : `Synthetic Support Associate ${index}`,
    description: "Synthetic listing for local release capacity measurement.", requiredSkills: [index % 2 ? "SQL" : "Python"],
  })) });

  const clients = [];
  for (let index = 0; index < 16; index++) {
    const owner = await account();
    clients.push({ owner, resume: await resume(owner), requestId: randomUUID() });
  }
  const burstOwner = await account();
  const burst = [];
  for (let index = 0; index < 5; index++) burst.push({ owner: burstOwner, resume: await resume(burstOwner), requestId: randomUUID() });

  let worker = launch(["dist/analysis/run-worker.js"]);
  let peak = 0;
  async function activeDepth() {
    const depth = await db.resumeAnalysisJob.count({ where: { state: { in: ["queued", "running"] } } });
    peak = Math.max(peak, depth);
    return depth;
  }
  const depthTimer = setInterval(() => { void activeDepth().catch(() => undefined); }, 100);
  let steady;
  let stress;
  let burstResults;
  let drainMs;
  try {
    steady = await phase(clients.slice(0, 4), 10_000, 100);
    await until(async () => (await activeDepth()) === 0);
    await stop(worker);
    stress = await phase(clients.slice(4), 8000, 40);
    burstResults = await Promise.all(burst.map((client) => enqueue(client)));
    await activeDepth();
    const resumeAt = performance.now();
    worker = launch(["dist/analysis/run-worker.js"]);
    await until(async () => (await activeDepth()) === 0, 45_000);
    drainMs = Math.round(performance.now() - resumeAt);
  } finally { clearInterval(depthTimer); }

  const normal = await db.resumeAnalysisJob.findMany({ select: {
    id: true, state: true, attempts: true, providerAttempts: { select: { outcome: true } },
    resume: { select: { analysis: { select: { generationVersion: true } } } },
  } });
  const jobs = [...steady.jobs, ...stress.jobs];
  const singleResults = jobs.every(Boolean) && new Set(jobs).size === 16 &&
    normal.every((row) => row.state === "succeeded" && row.attempts === 1 && row.providerAttempts.length === 1 &&
      row.resume.analysis?.generationVersion === 1);
  const recoveryOwner = await account();
  const recovery = { owner: recoveryOwner, resume: await resume(recoveryOwner), requestId: randomUUID() };
  await stop(worker);
  const queued = await enqueue(recovery);
  assert.equal(queued.status, 202);
  const recoveryId = queued.data.id;
  const providerModule = new URL("../apps/api/dist/analysis/providers.js", import.meta.url).href;
  const delayProvider = `import { FakeResumeProvider } from ${JSON.stringify(providerModule)}; FakeResumeProvider.prototype.extract = async () => new Promise(() => {});`;
  worker = launch(["--import", `data:text/javascript,${encodeURIComponent(delayProvider)}`, "dist/analysis/run-worker.js"]);
  await until(() => db.aiProviderAttempt.findFirst({ where: { jobId: recoveryId, outcome: "started" }, select: { id: true } }));
  await stop(worker, "SIGKILL");
  const abandoned = await db.resumeAnalysisJob.findUniqueOrThrow({ where: { id: recoveryId } });
  assert.equal(abandoned.state, "running");
  assert.ok(abandoned.leaseUntil > new Date());
  await db.resumeAnalysisJob.update({ where: { id: recoveryId }, data: { leaseUntil: new Date(0) } });
  const resumedAt = performance.now();
  worker = launch(["dist/analysis/run-worker.js"]);
  await until(async () => (await request("status", `/analysis-jobs/${recoveryId}`, { cookie: recoveryOwner.cookie })).data?.state === "succeeded");
  const recoveryMs = Math.round(performance.now() - resumedAt);
  const recovered = await db.resumeAnalysisJob.findUniqueOrThrow({ where: { id: recoveryId }, select: {
    attempts: true, providerAttempts: { orderBy: { claim: "asc" }, select: { outcome: true } },
    resume: { select: { analysis: { select: { generationVersion: true } } } },
  } });
  const replay = await enqueue(recovery);
  const recoveryPassed = recovered.attempts === 2 && recovered.resume.analysis?.generationVersion === 1 &&
    recovered.providerAttempts.map(({ outcome }) => outcome).join(",") === "interrupted,succeeded" && replay.data?.id === recoveryId;
  const jobIsolation = await request("status", `/analysis-jobs/${recoveryId}`, { cookie: clients[0].owner.cookie });
  assert.equal(jobIsolation.status, 404);
  await stop(worker);
  await stop(api);
  const captured = logs.join("");
  const redacted = secrets.every((secret) => !captured.includes(secret));
  const limited = burstResults.filter(({ status }) => status === 429).length;
  const passed = singleResults && recoveryPassed && redacted && limited >= 1 && burstResults.every(({ status }) => [202, 429].includes(status)) &&
    peak <= 24 && drainMs <= 45_000 && [steady, stress].every(({ report }, index) =>
      report.unexpectedRate < 0.01 && Object.values(report.metrics).every(({ p95Ms }) => p95Ms !== null && p95Ms <= (index ? 750 : 350)));
  console.log(JSON.stringify({ steady: steady.report, stress: stress.report, queue: { peak, drainMs, completed: normal.length,
    singleResults, burstLimited: limited }, workerRecovery: { ms: recoveryMs, attempts: recovered.attempts, singleResult: recoveryPassed },
    privateLogMarkersAbsent: redacted, passed }, null, 2));
  if (!passed) process.exitCode = 1;
} finally {
  await Promise.all([...children].map((child) => stop(child)));
  await db.$disconnect();
}
