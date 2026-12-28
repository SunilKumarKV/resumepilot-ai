import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const apiEnvironment = new URL("../apps/api/dist/config/environment.js", import.meta.url).href;
const valid = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://fixture@127.0.0.1:1/unused",
  WEB_ORIGIN: "https://app.example.test",
  PUBLIC_SITE_URL: "https://app.example.test",
  SESSION_SECRET: "synthetic-verification-session-0000000",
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
  [{ SESSION_SECRET: "too-short" }, "SESSION_SECRET"],
  [{ AI_PROVIDER: undefined }, "AI_PROVIDER"],
  [{ JOB_EMBEDDINGS: undefined }, "JOB_EMBEDDINGS"],
  [{ AI_PROVIDER: "fake" }, "AI_PROVIDER"],
  [{ JOB_EMBEDDINGS: "fake" }, "ALLOW_FAKE_EMBEDDINGS_IN_PRODUCTION"],
  [{ GEMINI_API_KEY: undefined }, "GEMINI_API_KEY"],
  [{ MAIL_DRIVER: undefined }, "MAIL_DRIVER"],
  [{ MAIL_DRIVER: "console" }, "MAIL_DRIVER"],
  [{ MAIL_DRIVER: "off" }, "ALLOW_NO_EMAIL_IN_PRODUCTION"],
  [{ SMTP_HOST: undefined }, "SMTP_HOST"],
  [{ SMTP_FROM: undefined }, "SMTP_FROM"],
  [{ SMTP_USER: "fixture" }, "SMTP_PASSWORD"],
  [{ BILLING_MODE: undefined }, "BILLING_MODE"],
  [{ BILLING_MODE: "sandbox" }, "ALLOW_SANDBOX_BILLING_IN_PRODUCTION"],
  [{ BILLING_MODE: "fake" }, "BILLING_MODE"],
];

const env = {
  ...process.env, ...valid, API_INTERNAL_ORIGIN: "http://127.0.0.1:1",
  SHOW_SAMPLE_CONTENT: "false", WEB_INDEXABLE: "true", VERCEL_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1", PUBLIC_OPERATOR_NAME: "Verification operator",
  PUBLIC_CONTACT_EMAIL: "launch-contact@example.test",
};
const build = spawnSync("pnpm", ["build"], { cwd: root, env, stdio: "inherit" });
assert.equal(build.status, 0, "Production build failed");

function checkConfig(overrides = {}) {
  const settings = Object.fromEntries(Object.entries({ ...valid, ...overrides }).filter(([, value]) => value !== undefined));
  return spawnSync(process.execPath, ["--input-type=module", "-e",
    `import { loadEnvironment } from ${JSON.stringify(apiEnvironment)}; loadEnvironment();`],
  { cwd: root, env: settings, encoding: "utf8", timeout: 10_000 });
}

assert.equal(checkConfig().status, 0, "Valid synthetic configuration should start");
assert.equal(checkConfig({ MAIL_DRIVER: "off", ALLOW_NO_EMAIL_IN_PRODUCTION: "true" }).status, 0);
for (const [overrides, variable] of bad) {
  const result = checkConfig(overrides);
  assert.equal(result.status, 1, `Expected startup to reject ${variable}`);
  assert.ok(result.stderr.includes(variable), `Expected an error naming ${variable}`);
  assert.ok(!result.stderr.includes(valid.GEMINI_API_KEY) && !result.stderr.includes(valid.SESSION_SECRET));
}

async function verifySite(env, indexable) {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const next = fileURLToPath(new URL("../apps/web/node_modules/next/dist/bin/next", import.meta.url));
  const server = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { cwd: fileURLToPath(new URL("../apps/web/", import.meta.url)), env, stdio: "inherit" });

  const request = (path) => fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
  const forbidden = /\b(?:demo|sample|fake|mock|placeholder|lorem|coming soon|test mode|synthetic|practice job)\b/i;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 40 && server.exitCode === null; attempt++) {
      if (await request("/login").then((response) => response.ok).catch(() => false)) {
        ready = true;
        break;
      }
      await wait(250);
    }
    assert.ok(ready, "Production web server did not become ready");
    const publicPages = ["/", "/privacy", "/terms", "/contact", "/data-privacy"];
    for (const path of [...publicPages, "/pricing", "/login", "/register", "/jobs"]) {
      const response = await request(path);
      const allowed = path === "/pricing" ? [200, 404] : path === "/jobs" ? [200, 307, 308] : [200];
      assert.ok(allowed.includes(response.status), `Unexpected HTTP status on ${path}`);
      const html = await response.text();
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
    for (const path of ["/sample-comparison", "/recommendations?practice=true", "/sample-resume.pdf", "/comparison-preview-light.webp", "/comparison-preview-dark.webp"]) {
      const response = await request(path);
      assert.equal(response.status, 404, `${path} must be disabled`);
    }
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
    if (server.exitCode === null) {
      server.kill();
      await once(server, "exit");
    }
  }
}

await verifySite(env, true);
const staging = { ...env, WEB_INDEXABLE: "false" };
const stagingBuild = spawnSync("pnpm", ["--filter", "@resumepilot/web", "build"], {
  cwd: root, env: staging, stdio: "inherit",
});
assert.equal(stagingBuild.status, 0, "Staging web build failed");
await verifySite(staging, false);
console.log("Production guards, public metadata, sitemap, sample availability and staging noindex passed.");
