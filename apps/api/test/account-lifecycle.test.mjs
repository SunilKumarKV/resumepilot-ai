import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { ACCOUNT_MAIL } from "../dist/accounts/mail.js";
import { DatabaseService } from "../dist/database/database.module.js";

const password = "Synthetic-Recovery-2026";
const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

async function setup(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const deliveries = [];
  app.get(ACCOUNT_MAIL).send = async (message) => { deliveries.push(message); };
  const emails = [];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  function request(path, { method = "GET", body, cookie, requestOrigin = origin, forwarded } = {}) {
    const headers = { Origin: requestOrigin };
    if (cookie) headers.Cookie = cookie;
    if (forwarded) headers["X-Forwarded-For"] = forwarded;
    if (body && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
    return fetch(base + path, { method, headers, body: body instanceof FormData ? body : JSON.stringify(body) });
  }
  const newEmail = () => {
    const email = `lifecycle-${randomUUID()}@example.test`;
    emails.push(email);
    return email;
  };
  const post = (path, body, cookie) => request(path, { method: "POST", body, cookie });
  async function candidate() {
    const email = newEmail();
    assert.equal((await post("/auth/register", { email, password, displayName: "Synthetic Safety" })).status, 201);
    const login = await post("/auth/login", { email, password });
    assert.equal(login.status, 200);
    return { ...await login.json(), cookie: login.headers.get("set-cookie").split(";")[0] };
  }
  async function token(email, route, previous) {
    for (let i = 0; i < 100; i++) {
      const message = deliveries.findLast((item) => item.to === email && item.text.includes(`/${route}#`));
      if (message) {
        const url = new URL(message.text.split(/\s+/).at(-1));
        const value = new URLSearchParams(url.hash.slice(1)).get("token");
        if (value !== previous) return value;
      }
      await setTimeout(20);
    }
    assert.fail("Expected a new account email.");
  }
  return { db, request, post, candidate, token, newEmail, deliveries };
}

test("reset is non-enumerating, expires after 30 minutes, and revokes all sessions exactly once", async (t) => {
  const { db, candidate, post, request, token, newEmail } = await setup(t);
  const { id, email, cookie } = await candidate();
  const other = await post("/auth/login", { email, password });
  const otherCookie = other.headers.get("set-cookie").split(";")[0];
  for (const address of [email, newEmail()]) {
    const response = await post("/auth/request-reset", { email: address });
    assert.equal(response.status, 204);
    assert.equal(await response.text(), "");
  }
  const expired = await token(email, "reset-password");
  const digest = createHash("sha256").update(expired).digest("hex");
  const record = await db.accountToken.findUniqueOrThrow({ where: { digest } });
  assert.ok(record.expiresAt.getTime() - Date.now() > 29 * 60_000);
  assert.ok(record.expiresAt.getTime() - Date.now() <= 30 * 60_000);
  await db.accountToken.update({ where: { digest }, data: { expiresAt: new Date(0) } });
  assert.equal((await post("/auth/reset", { token: expired, password })).status, 400);
  assert.equal((await post("/auth/request-reset", { email })).status, 204);
  const fresh = await token(email, "reset-password", expired);
  const body = { token: fresh, password: `${password}-new` };
  const [first, second] = await Promise.all([post("/auth/reset", body), post("/auth/reset", body)]);
  assert.deepEqual([first.status, second.status].sort(), [204, 400]);
  assert.equal(await db.session.count({ where: { userId: id } }), 0);
  for (const session of [cookie, otherCookie]) assert.equal((await request("/auth/me", { cookie: session })).status, 401);
  assert.equal((await post("/auth/login", { email, password })).status, 401);
  assert.equal((await post("/auth/login", { email, password: body.password })).status, 200);
});

test("verification is single-use and account changes retain Origin and password checks", async (t) => {
  const { candidate, token, post, request, newEmail } = await setup(t);
  const { email, cookie } = await candidate();
  const verify = await token(email, "verify-email");
  assert.equal((await request("/auth/verify", { method: "POST", body: { token: verify }, requestOrigin: "https://other.example" })).status, 403);
  assert.equal((await post("/auth/verify", { token: verify })).status, 204);
  assert.equal((await post("/auth/verify", { token: verify })).status, 400);
  assert.deepEqual(await (await request("/account/verification", { cookie })).json(), { verified: true });

  const changed = newEmail();
  const patch = (path, body) => request(path, { method: "PATCH", body, cookie });
  assert.equal((await patch("/account/email", { email: changed, currentPassword: "wrong" })).status, 401);
  assert.equal((await patch("/account/email", { email: changed, currentPassword: password })).status, 204);
  const pending = await (await request("/account", { cookie })).json();
  assert.equal(pending.email, email);
  const changeLink = await token(changed, "verify-email");
  assert.equal((await post("/auth/verify", { token: changeLink })).status, 204);
  assert.equal((await patch("/account/name", { displayName: "Candidate renamed" })).status, 204);
  const login = await post("/auth/login", { email: changed, password });
  const otherCookie = login.headers.get("set-cookie").split(";")[0];
  const settings = await (await request("/account", { cookie })).json();
  assert.equal(settings.displayName, "Candidate renamed");
  assert.equal(settings.sessions.length, 2);
  assert.equal(settings.sessions.filter((session) => session.current).length, 1);
  assert.ok(settings.sessions.every((session) => !("tokenDigest" in session)));
  assert.equal((await request("/account/sessions", { method: "DELETE", cookie })).status, 204);
  assert.equal((await request("/auth/me", { cookie: otherCookie })).status, 401);
  assert.equal((await patch("/account/password", { password: `${password}-changed`, currentPassword: password })).status, 204);
  assert.equal((await request("/auth/me", { cookie })).status, 401);
});

test("export omits credentials and deletion removes uploaded resume records and dependent data", async (t) => {
  const { db, candidate, request } = await setup(t);
  const { id, email, cookie } = await candidate();
  const form = new FormData();
  const bytes = await readFile(new URL("./fixtures/resume-text.pdf", import.meta.url));
  form.set("file", new Blob([bytes], { type: "application/pdf" }), "Synthetic.pdf");
  const uploaded = await request("/resumes", { method: "POST", body: form, cookie });
  assert.equal(uploaded.status, 201);
  const resume = await uploaded.json();
  await db.resumeAnalysis.create({ data: { resumeId: resume.id, edits: {} } });
  const job = await db.jobDescription.create({ data: { userId: id, title: "Synthetic job", description: "Synthetic listing" } });
  await db.application.create({ data: { userId: id, resumeId: resume.id, jobTitle: job.title,
    requestId: randomUUID(), requestFingerprint: "a".repeat(64), sample: false } });
  await db.savedAnalysis.create({ data: { userId: id, resumeId: resume.id, requestId: randomUUID(), comparisonToken: "b".repeat(64),
    jobId: job.id, jobSource: "private", jobTitle: job.title, resumeName: resume.fileName, snapshot: {} } });
  assert.equal((await request("/account/export")).status, 401);
  const response = await request("/account/export", { cookie });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.match(response.headers.get("content-disposition"), /attachment/);
  const data = await response.json();
  assert.equal(data.email, email);
  assert.equal(data.resumes[0].fileName, "Synthetic.pdf");
  assert.deepEqual(data.resumes[0].analysis.edits, {});
  assert.equal(data.savedAnalyses[0].jobTitle, job.title);
  assert.equal(data.applications[0].jobTitle, job.title);
  assert.ok(!/passwordHash|tokenDigest|generationToken|comparisonToken|extractedText/.test(JSON.stringify(data)));
  assert.equal((await request("/account", { method: "DELETE", cookie, body: { currentPassword: "wrong" } })).status, 401);
  assert.equal((await request("/account", { method: "DELETE", cookie, body: { currentPassword: password } })).status, 204);
  assert.equal(await db.user.count({ where: { id } }), 0);
  assert.equal(await db.resume.count({ where: { userId: id } }), 0);
  assert.equal(await db.resumeAnalysis.count({ where: { resumeId: resume.id } }), 0);
  assert.equal(await db.session.count({ where: { userId: id } }), 0);
  assert.equal(await db.accountToken.count({ where: { userId: id } }), 0);
  assert.equal(await db.careerProfile.count({ where: { userId: id } }), 0);
  assert.equal(await db.application.count({ where: { userId: id } }), 0);
  assert.equal(await db.savedAnalysis.count({ where: { userId: id } }), 0);
  assert.equal(await db.jobDescription.count({ where: { userId: id } }), 0);
  assert.equal((await request("/resumes", { cookie })).status, 401);
});

test("login applies an IP budget across accounts and ignores untrusted forwarded headers", async (t) => {
  const { request, newEmail } = await setup(t);
  for (let index = 0; index < 30; index++) {
    const response = await request("/auth/login", { method: "POST", body: { email: newEmail(), password }, forwarded: `192.0.2.${index + 1}` });
    assert.equal(response.status, 401);
  }
  const response = await request("/auth/login", { method: "POST", body: { email: newEmail(), password } });
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("retry-after")) > 0);
});
