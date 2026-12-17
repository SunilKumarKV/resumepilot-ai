import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { deliverJobAlertEmails } from "../dist/job-alerts/email.js";
import { ErrorMonitor } from "../dist/error-monitor.js";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";

import { emptyExtraction } from "../dist/analysis/schema.js";
import { DatabaseService } from "../dist/database/database.module.js";

const facts = { title: "Campus timetable app" };
async function setup(t) {
  const previous = { AI_PROVIDER: process.env.AI_PROVIDER, AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS };
  process.env.AI_PROVIDER = "fake";
  process.env.AI_TIMEOUT_MS = "150";
  let app;
  try {
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  const db = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  function request(path, { method = "GET", cookie, body, origin = process.env.WEB_ORIGIN ?? "http://localhost:3000" } = {}) {
    const headers = new Headers({ Origin: origin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  }
  async function candidate() {
    const email = `coach-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-Project-2026" };
    const created = await request("/auth/register", { method: "POST", body: { ...credentials, displayName: "Candidate" } });
    assert.equal(created.status, 201);
    const session = await request("/auth/login", { method: "POST", body: credentials });
    assert.equal(session.status, 200);
    return { id: (await session.json()).id, cookie: session.headers.get("set-cookie").split(";")[0] };
  }

  const owner = await candidate();
  const extraction = {
    ...emptyExtraction(),
    projects: [{ name: facts.title, details: null, sourceExcerpt: `Project: ${facts.title}` }],
  };
  const resume = await db.resume.create({ data: {
    userId: owner.id, fileName: "Synthetic project.pdf", fileSize: 100,
    extractedText: `Project: ${facts.title}`, analysis: { create: { extraction } },
  } });
  return { request, owner, resume, db, other: await candidate() };
}

test("private cover letters can be generated, edited, exported and removed", async (t) => {
  const { request, owner, resume, other } = await setup(t);
  const body = { resumeId: resume.id, provider: "fake", consent: true, tone: "warm", job: { title: "Junior Developer", description: "Build timetable features" } };
  const generate = (cookie, values = body) => request("/cover-letters", { method: "POST", cookie, body: values });
  assert.equal((await generate(other.cookie)).status, 404);
  assert.equal((await generate(owner.cookie, { ...body, consent: false })).status, 400);
  const created = await generate(owner.cookie);
  assert.equal(created.status, 201);
  const letter = await created.json();
  assert.match(letter.body, /Campus timetable app/);
  const path = `/cover-letters/${letter.id}`;
  assert.equal((await request(`${path}/pdf`, { cookie: other.cookie })).status, 404);
  const saved = await request(path, { cookie: owner.cookie, method: "PATCH", body: { body: "Candidate-approved letter" } });
  assert.equal((await saved.json()).body, "Candidate-approved letter");
  const pdf = await request(`${path}/pdf`, { cookie: owner.cookie });
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.match(await pdf.text(), /^%PDF/);
  assert.equal((await request(path, { cookie: owner.cookie, method: "DELETE" })).status, 204);
});

test("editor rejects stale saves and publishes a separate version", async (t) => {
  const { request, owner, resume, other, db } = await setup(t);
  const path = `/resume-editor/${resume.id}`;
  assert.equal((await request(path, { cookie: other.cookie })).status, 404);
  const draft = await (await request(path, { cookie: owner.cookie })).json();
  const body = { revision: draft.revision, title: "Edited resume", sections: draft.sections };
  const save = () => request(path, { cookie: owner.cookie, method: "PATCH", body });
  const saved = await save();
  assert.equal(saved.status, 200);
  assert.ok((await saved.json()).readiness);
  assert.equal((await save()).status, 409);
  const version = await request(`${path}/versions`, { cookie: owner.cookie, method: "POST" });
  assert.equal(version.status, 201);
  assert.notEqual((await version.json()).id, resume.id);
  assert.equal((await db.resume.findUniqueOrThrow({ where: { id: resume.id } })).extractedText, resume.extractedText);
  assert.match(await (await request(`${path}/pdf`, { cookie: owner.cookie })).text(), /^%PDF/);
});

test("inbox notices and preferences belong to the signed-in user", async (t) => {
  const { request, owner, other, db } = await setup(t);
  const notice = await db.accountNotice.create({ data: { userId: owner.id, kind: "password_changed" } });
  const inbox = async (cookie) => (await request("/notifications", { cookie })).json();
  assert.equal((await inbox(owner.cookie)).unread, 1);
  assert.equal((await inbox(other.cookie)).unread, 0);
  assert.equal((await request(`/notifications/${notice.id}/read`, { cookie: other.cookie, method: "POST" })).status, 404);
  assert.equal((await request("/notifications/preferences", { cookie: owner.cookie, method: "PATCH", body: { emailEnabled: true } })).status, 403);
  assert.equal((await request("/notifications/read-all", { cookie: owner.cookie, method: "POST" })).status, 204);
  assert.equal((await inbox(owner.cookie)).unread, 0);
});

test("error monitoring is opt-in and excludes the exception and request", (t) => {
  const previous = process.env.ERROR_MONITOR_URL;
  t.after(() => {
    if (previous) process.env.ERROR_MONITOR_URL = previous;
    else delete process.env.ERROR_MONITOR_URL;
  });
  const replies = [];
  const requests = [];
  const filter = new ErrorMonitor({ isHeadersSent: () => false, reply: (...args) => replies.push(args) });
  const host = { getArgByIndex: () => ({ cookie: "sensitive-session", resume: "sensitive-resume" }) };
  t.mock.method(globalThis, "fetch", async (url, options) => { requests.push({ url, ...options }); });
  delete process.env.ERROR_MONITOR_URL;
  filter.catch(new Error("secret@example.test"), host);
  assert.equal(requests.length, 0);
  process.env.ERROR_MONITOR_URL = "https://monitor.example.test/collect";
  filter.catch(new Error("secret@example.test"), host);
  assert.equal(requests.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(requests[0].body)).sort(), ["at", "event", "service", "status"]);
  assert.match(replies[1][1].message, /^Internal Server Error$/i);
});

test("job alert email respects verification and opt-in and retries failed delivery", async (t) => {
  const { db, request, owner } = await setup(t);
  const cell = await db.placementCell.create({ data: { slug: `email-${randomUUID()}`, name: "Synthetic email campus" } });
  try {
    await db.placementMembership.create({ data: { cellId: cell.id, userId: owner.id, role: "student" } });
    const job = await db.campusJob.create({ data: { cellId: cell.id, title: "Synthetic email job", description: "Test", status: "published" } });
    const search = await db.savedJobSearch.create({ data: { userId: owner.id, name: "Daily jobs", filters: {}, frequency: "daily" } });
    await db.jobNotification.create({ data: { userId: owner.id, jobId: job.id, eventKey: "new-match", searchIds: [search.id] } });
    const messages = [];
    let fail = true;
    const send = async (message) => {
      if (fail) throw new Error("Synthetic transport failure");
      messages.push(message);
    };
    const deliver = () => deliverJobAlertEmails(db, { send }, "https://candidate.example.test");
    assert.equal(await deliver(), 0);
    await db.user.update({ where: { id: owner.id }, data: { emailVerifiedAt: new Date() } });
    const optIn = await request("/notifications/preferences", { cookie: owner.cookie, method: "PATCH", body: { emailEnabled: true } });
    assert.equal(optIn.status, 204);
    assert.equal(await deliver(), 1);
    fail = false;
    assert.equal(await deliver(), 0);
    assert.equal(await deliver(), 0);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].text, "Read your new job alerts: https://candidate.example.test/notifications");
  } finally {
    await db.placementCell.delete({ where: { id: cell.id } });
  }
});
