import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const apiMain = fileURLToPath(new URL("../apps/api/dist/main.js", import.meta.url));
const apiEnvironment = new URL("../apps/api/dist/config/environment.js", import.meta.url).href;
const webDistDir = fileURLToPath(new URL("../apps/web/.next-verify", import.meta.url));
const webTsconfig = fileURLToPath(new URL("../apps/web/tsconfig.json", import.meta.url));
const valid = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://fixture@127.0.0.1:1/unused",
  WEB_ORIGIN: "https://app.example.test",
  PUBLIC_SITE_URL: "https://app.example.test",
  INTERNAL_PROXY_SECRET: "synthetic-verification-proxy-key-0000000",
  AI_PROVIDER: "gemini",
  GEMINI_API_KEY: "synthetic-unused-key",
  JOB_EMBEDDINGS: "gemini",
  MAIL_DRIVER: "smtp",
  SMTP_HOST: "localhost",
  SMTP_FROM: "fixture@example.test",
  BILLING_MODE: "disabled",
};
const bad = [
  [{ DATABASE_URL: undefined }, "DATABASE_URL"],
  [{ WEB_ORIGIN: undefined }, "WEB_ORIGIN"],
  [{ PUBLIC_SITE_URL: undefined }, "PUBLIC_SITE_URL"],
  [{ INTERNAL_PROXY_SECRET: "too-short" }, "INTERNAL_PROXY_SECRET"],
  [{ INTERNAL_PROXY_SECRET: undefined }, "INTERNAL_PROXY_SECRET"],
  [{ AI_PROVIDER: undefined }, "AI_PROVIDER"],
  [{ JOB_EMBEDDINGS: undefined }, "JOB_EMBEDDINGS"],
  [{ AI_PROVIDER: "fake" }, "AI_PROVIDER"],
  [{ AI_PROVIDER: "fake", ALLOW_FAKE_AI_IN_PRODUCTION: "true" }, "AI_PROVIDER"],
  [{ JOB_EMBEDDINGS: "fake", ALLOW_FAKE_EMBEDDINGS_IN_PRODUCTION: "true" }, "JOB_EMBEDDINGS"],
  [{ SHOW_SAMPLE_CONTENT: "true" }, "SHOW_SAMPLE_CONTENT"],
  [{ SHOW_PRACTICE_JOBS: "true" }, "SHOW_PRACTICE_JOBS"],
  [{ JOB_SOURCE_FIXTURES: "true", ALLOW_FIXTURES_IN_PRODUCTION: "true" }, "JOB_SOURCE_FIXTURES"],
  [{ GEMINI_API_KEY: undefined }, "GEMINI_API_KEY"],
  [{ MAIL_DRIVER: undefined }, "MAIL_DRIVER"],
  [{ MAIL_DRIVER: "console" }, "MAIL_DRIVER"],
  [{ MAIL_DRIVER: "off" }, "ALLOW_NO_EMAIL_IN_PRODUCTION"],
  [{ SMTP_HOST: undefined }, "SMTP_HOST"],
  [{ SMTP_FROM: undefined }, "SMTP_FROM"],
  [{ SMTP_USER: "fixture" }, "SMTP_PASSWORD"],
  [{ BILLING_MODE: undefined }, "BILLING_MODE"],
  [{ BILLING_MODE: "sandbox", ALLOW_SANDBOX_BILLING_IN_PRODUCTION: "true" }, "BILLING_MODE"],
  [{ BILLING_MODE: "fake" }, "BILLING_MODE"],
];

const env = {
  ...process.env, ...valid, API_INTERNAL_ORIGIN: "http://127.0.0.1:1",
  SHOW_SAMPLE_CONTENT: "false", WEB_INDEXABLE: "true", VERCEL_ENV: "production", CSP_ENFORCE: "false",
  NEXT_DIST_DIR: ".next-verify",
  NEXT_TELEMETRY_DISABLED: "1", PUBLIC_OPERATOR_NAME: "Verification operator",
  PUBLIC_CONTACT_EMAIL: "launch-contact@example.test",
};
function checkConfig(overrides = {}) {
  const settings = Object.fromEntries(Object.entries({ ...valid, ...overrides }).filter(([, value]) => value !== undefined));
  return spawnSync(process.execPath, ["--input-type=module", "-e",
    `import { loadEnvironment } from ${JSON.stringify(apiEnvironment)}; loadEnvironment();`],
  { cwd: root, env: settings, encoding: "utf8", timeout: 10_000 });
}

async function freePort() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

async function stop(server) {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const exited = once(server, "exit");
  server.kill();
  await exited;
}

async function waitForHttp(server, request) {
  for (let attempt = 0; attempt < 40 && server.exitCode === null; attempt++) {
    if (await request().then((response) => response.ok).catch(() => false)) return;
    await wait(250);
  }
  assert.fail("Production server did not become ready");
}

async function verifyApi() {
  const port = await freePort();
  const endpoint = `http://127.0.0.1:${port}/health`;
  const server = spawn(process.execPath, [apiMain], {
    cwd: root, env: { ...valid, API_PORT: String(port) }, stdio: "inherit",
  });
  const request = (origin) => fetch(endpoint, {
    headers: { Origin: origin }, signal: AbortSignal.timeout(5_000),
  });
  try {
    await waitForHttp(server, () => request(valid.WEB_ORIGIN));
    const allowed = await request(valid.WEB_ORIGIN);
    assert.deepEqual(await allowed.json(), { status: "ok", ai: { configured: true } });
    assert.equal(allowed.headers.get("access-control-allow-origin"), valid.WEB_ORIGIN);
    assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
    assert.equal(allowed.headers.get("x-content-type-options"), "nosniff");
    assert.equal(allowed.headers.get("referrer-policy"), "no-referrer");
    assert.equal(allowed.headers.get("content-security-policy"), "frame-ancestors 'none'");
    assert.equal(allowed.headers.get("strict-transport-security"), "max-age=15552000");
    const disallowed = await request("https://untrusted.example.test");
    assert.equal(disallowed.headers.get("access-control-allow-origin"), null);
    await disallowed.body?.cancel();
    const worker = await fetch(`http://127.0.0.1:${port}/ready/worker`, { signal: AbortSignal.timeout(5_000) });
    assert.equal(worker.status, 503);
    assert.equal(worker.headers.get("cache-control"), "no-store");
    assert.deepEqual(await worker.json(), { status: "unavailable" });
  } finally {
    await stop(server);
  }
}

function verifyWebHeaders(response, referrer = "strict-origin-when-cross-origin") {
  const { headers } = response;
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("referrer-policy"), referrer);
  assert.equal(headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=(), payment=()");
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.equal(headers.get("strict-transport-security"), "max-age=15552000");
}

function verifyPolicy(response, enforced, html = "") {
  const active = "content-security-policy";
  const reportOnly = "content-security-policy-report-only";
  assert.equal(response.headers.get(enforced ? reportOnly : active), null);
  const policy = response.headers.get(enforced ? active : reportOnly) ?? "";
  const nonce = /'nonce-([a-f0-9-]+)'/.exec(policy)?.[1];
  assert.ok(nonce, "Expected a per-request script nonce");
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /(?:^|; )connect-src 'self'(?:;|$)/);
  assert.doesNotMatch(policy, /unsafe-eval/);
  if (html && response.ok) {
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>/g), ([tag]) => tag);
    assert.ok(scripts.length > 1, "Expected init and framework script tags in the rendered page");
    for (const tag of scripts) assert.ok(tag.includes(`nonce="${nonce}"`), "Script tag missing the response nonce");
  }
  return nonce;
}

async function verifySite(env, indexable) {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const next = fileURLToPath(new URL("../apps/web/node_modules/next/dist/bin/next", import.meta.url));
  const server = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { cwd: fileURLToPath(new URL("../apps/web/", import.meta.url)), env, stdio: "inherit" });

  const request = (path) => fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
  const forbidden = /\b(?:demo|sample|fake|mock|placeholder|lorem|coming soon|test mode|synthetic|practice job)\b/i;
  try {
    await waitForHttp(server, () => request("/login"));
    const enforced = env.CSP_ENFORCE === "true";
    const publicPages = ["/", "/privacy", "/terms", "/contact", "/data-privacy"];
    for (const path of [...publicPages, "/pricing", "/login", "/register", "/jobs"]) {
      const response = await request(path);
      const allowed = path === "/pricing" ? [200, 404] : path === "/jobs" ? [200, 307, 308] : [200];
      assert.ok(allowed.includes(response.status), `Unexpected HTTP status on ${path}`);
      verifyWebHeaders(response);
      const html = await response.text();
      if (path === "/") {
        const nonce = verifyPolicy(response, enforced, html);
        const repeat = await request(path);
        assert.notEqual(verifyPolicy(repeat, enforced), nonce);
        await repeat.body?.cancel();
      }
      if (path === "/jobs") {
        assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
        // Streaming routes may send an HTML redirect after the shell has flushed.
        if (response.status === 200) {
          assert.match(html, /http-equiv="refresh" content="\d+;url=\/login(?:[?"])/);
        } else {
          assert.equal(new URL(response.headers.get("location") ?? "", origin).pathname, "/login");
        }
        verifyPolicy(response, enforced, html);
      }
      const text = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
        .replace(/<!--[^]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      assert.ok(!forbidden.test(text), `Unexpected sample or testing wording on ${path}`);
      if (publicPages.includes(path)) {
        const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
        assert.ok(canonical, `Missing canonical on ${path}`);
        assert.equal(new URL(canonical).href, new URL(path, valid.PUBLIC_SITE_URL).href, `Incorrect canonical on ${path}`);
        assert.match(html, indexable ? /name="robots" content="index, follow"/ : /name="robots" content="noindex, nofollow"/);
        assert.ok(html.includes("/social-preview.png"), `Missing social card on ${path}`);
      }
      if (path === "/contact") assert.ok(html.includes('href="mailto:launch-contact@example.test"'));
      if (path === "/login") assert.match(html, /name="robots" content="noindex, nofollow"/);
      if (path === "/") assert.ok(!html.includes('href="/sample-comparison"'));
    }
    for (const path of ["/sample-comparison", "/recommendations?practice=true", "/sample-resume.pdf", "/comparison-preview-light.webp", "/comparison-preview-dark.webp",
      "/resumepilot-preview.webp", "/%73ample-resume.pdf", "/_next/image?url=%2Fcomparison-preview-light.webp&w=640&q=75",
      "/_next/image?url=%2Fresumepilot-preview.webp&w=640&q=75",
    ]) {
      const response = await request(path);
      assert.equal(response.status, 404, `${path} must be disabled`);
    }
    const share = await request("/shared-resume");
    assert.equal(share.status, 200);
    verifyWebHeaders(share, "no-referrer");
    assert.equal(share.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.match(share.headers.get("cache-control") ?? "", /(?:^|, )no-store(?:,|$)/);
    verifyPolicy(share, enforced, await share.text());
    const sitemap = await request("/sitemap.xml");
    assert.equal(sitemap.status, 200);
    const xml = await sitemap.text();
    for (const path of publicPages) {
      const entry = `<loc>${new URL(path, valid.PUBLIC_SITE_URL).href}</loc>`;
      assert.equal(xml.includes(entry), indexable, `Unexpected sitemap state for ${path}`);
    }
    assert.doesNotMatch(xml, /sample-comparison|<loc>[^<]+\/jobs<\/loc>/);
    const robots = await request("/robots.txt").then((response) => response.text());
    assert.match(robots, indexable ? /^Disallow: \/jobs$/m : /^Disallow: \/$/m);
    const image = await request("/social-preview.png");
    assert.equal(image.status, 200);
    assert.match(image.headers.get("content-type") ?? "", /image\/png/);
  } finally {
    await stop(server);
  }
}

const originalTypeIncludes = new Set();
try {
  await rm(webDistDir, { recursive: true, force: true });
  for (const include of JSON.parse(await readFile(webTsconfig, "utf8")).include ?? []) {
    originalTypeIncludes.add(include);
  }
  const build = spawnSync("pnpm", ["build"], { cwd: root, env, stdio: "inherit" });
  assert.equal(build.status, 0, "Production build failed");

  assert.equal(checkConfig().status, 0, "Valid synthetic configuration should start");
  assert.equal(checkConfig({ MAIL_DRIVER: "off", ALLOW_NO_EMAIL_IN_PRODUCTION: "true" }).status, 0);
  for (const [overrides, variable] of bad) {
    const result = checkConfig(overrides);
    assert.equal(result.status, 1, `Expected startup to reject ${variable}`);
    assert.ok(result.stderr.includes(variable), `Expected an error naming ${variable}`);
    assert.ok(!result.stderr.includes(valid.GEMINI_API_KEY) && !result.stderr.includes(valid.INTERNAL_PROXY_SECRET));
  }

  const rejectedWeb = spawnSync("pnpm", ["--filter", "@resumepilot/web", "exec", "next", "start", "--hostname", "127.0.0.1", "--port", "0"], {
    cwd: root, env: { ...env, SHOW_SAMPLE_CONTENT: "true" }, encoding: "utf8", timeout: 15_000,
  });
  assert.equal(rejectedWeb.status, 1, "Production Next.js must reject the sample opt-in");
  assert.match(rejectedWeb.stderr, /SHOW_SAMPLE_CONTENT/);

  await verifyApi();
  await verifySite(env, true);
  const staging = { ...env, WEB_INDEXABLE: "false", CSP_ENFORCE: "true" };
  const stagingBuild = spawnSync("pnpm", ["--filter", "@resumepilot/web", "build"], {
    cwd: root, env: staging, stdio: "inherit",
  });
  assert.equal(stagingBuild.status, 0, "Staging web build failed");
  await verifySite(staging, false);
  console.log("Production guards, public metadata, sitemap, sample availability, staging noindex, security headers and both CSP modes passed.");
} finally {
  await rm(webDistDir, { recursive: true, force: true });
  const tsconfig = JSON.parse(await readFile(webTsconfig, "utf8"));
  const includes = tsconfig.include;
  if (Array.isArray(includes)) {
    const retained = includes.filter((include) =>
      originalTypeIncludes.has(include) || !include.startsWith(".next-verify/"));
    if (retained.length !== includes.length) {
      tsconfig.include = retained;
      await writeFile(webTsconfig, `${JSON.stringify(tsconfig, null, 2)}\n`);
    }
  }
}
