import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const db = new URL(process.env.DATABASE_URL ?? "postgresql://localhost");
assert.ok(["127.0.0.1", "localhost"].includes(db.hostname) && /^\/rp37_restore(?:_[a-z0-9]+)?$/.test(db.pathname) &&
  ["postgres:", "postgresql:"].includes(db.protocol) && !db.search && !db.hash, "A disposable loopback restore database is required.");
const previous = process.argv[2];
const email = process.env.RP37_SMOKE_EMAIL;
const password = process.env.RP37_SMOKE_PASSWORD;
assert.ok(previous && email?.endsWith("@example.test") && password, "Supply the previous build path and a synthetic account.");
const candidate = fileURLToPath(new URL("../", import.meta.url));
const web = "http://localhost:33009";
const api = "http://127.0.0.1:44009";
const children = new Set();
const env = { ...process.env, WEB_ORIGIN: web, API_INTERNAL_ORIGIN: api, API_PORT: "44009", AI_PROVIDER: "fake",
  JOB_EMBEDDINGS: "disabled", BILLING_MODE: "disabled", MAIL_DRIVER: "disabled", ERROR_MONITOR_URL: "",
  TRUSTED_PROXY_HOPS: "0", TRUSTED_PROXY_CIDRS: "" };
delete env.RP37_SMOKE_EMAIL;
delete env.RP37_SMOKE_PASSWORD;
delete env.NODE_OPTIONS;

async function get(origin, path, options) {
  return fetch(origin + path, { ...options, signal: AbortSignal.timeout(1500) }).catch(() => null);
}

async function ready(origin, path) {
  const until = performance.now() + 20_000;
  do {
    if ((await get(origin, path))?.ok) return;
    await wait(100);
  } while (performance.now() < until);
  throw new Error("Local build did not become ready.");
}

function start(root) {
  function run(dir, args, nodeEnv) {
    const child = spawn(process.execPath, args, { cwd: join(root, dir),
      env: { ...env, NODE_ENV: nodeEnv }, stdio: "ignore" });
    children.add(child);
    child.on("exit", () => children.delete(child));
    child.on("error", () => children.delete(child));
    return child;
  }
  const next = run("apps/web", ["node_modules/next/dist/bin/next", "start", "--hostname", "localhost", "--port", "33009"], "production");
  const backend = run("apps/api", ["dist/main.js"], "test");
  return [backend, next];
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), 4000);
  try { await exited; } finally { clearTimeout(timer); }
}

async function smoke() {
  await Promise.all([ready(api, "/ready"), ready(web, "/api/ready")]);
  const direct = await get(api, "/health");
  assert.equal((await direct?.json())?.status, "ok");
  assert.equal((await get(api, "/ready"))?.status, 200);
  const response = await get(web, "/api/auth/login", {
    method: "POST", headers: { Origin: web, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response?.status, 200);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  const headers = { Cookie: cookie };
  const dashboard = await get(web, "/dashboard", { headers, redirect: "manual" });
  assert.ok(dashboard?.ok);
  const reportList = await get(web, "/api/saved-analyses", { headers });
  assert.ok(reportList?.ok);
  assert.match(reportList.headers.get("cache-control") ?? "", /no-store/);
  const { reports } = await reportList.json();
  assert.ok(reports.length);
  const pdf = await get(web, `/api/saved-analyses/${reports[0].id}/pdf`, { headers });
  assert.equal(pdf?.status, 200);
  assert.match(pdf.headers.get("content-type") ?? "", /application\/pdf/);
  return { reportId: reports[0].id, reports: reports.length, score: reports[0].score };
}

async function swap(running, root) {
  const samples = [];
  let sampling = true;
  const monitoring = (async () => {
    while (sampling) {
      const now = performance.now();
      samples.push({ now, available: Boolean((await get(web, "/api/ready"))?.ok) });
      await wait(100);
    }
  })();
  try {
    await Promise.all(running.map(stop));
    const next = start(root);
    const verified = await smoke();
    const firstFailure = samples.findIndex(({ available }) => !available);
    const recovered = firstFailure < 0 ? null : samples.slice(firstFailure + 1).find(({ available }) => available);
    return { next, verified, failedProbes: samples.filter(({ available }) => !available).length,
      outageMs: firstFailure >= 0 && recovered ? Math.round(recovered.now - samples[firstFailure].now) : null };
  } finally { sampling = false; await monitoring; }
}

try {
  for (const origin of [api, web]) {
    assert.equal(await get(origin, "/health"), null, "Rollback requires unused local ports 44009 and 33009.");
  }
  const current = start(candidate);
  const restored = await smoke();
  const rolledBack = await swap(current, resolve(previous));
  assert.deepEqual(rolledBack.verified, restored);
  const redeployed = await swap(rolledBack.next, candidate);
  assert.deepEqual(redeployed.verified, restored);
  console.log(JSON.stringify({ restored: { reportCount: restored.reports, score: restored.score, pdf: true },
    rollback: { failedProbes: rolledBack.failedProbes, outageMs: rolledBack.outageMs },
    redeploy: { failedProbes: redeployed.failedProbes, outageMs: redeployed.outageMs } }, null, 2));
} finally {
  await Promise.all([...children].map(stop));
}
