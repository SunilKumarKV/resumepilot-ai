import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";

async function start(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try {
      await db.user.deleteMany({ where: { email: { in: emails } } });
    } finally {
      await app.close();
    }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
  function request(path, { method = "GET", cookie, body, requestOrigin = origin } = {}) {
    const headers = new Headers({ Origin: requestOrigin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  }

  async function candidate() {
    const email = `tracker-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-History-2026" };
    const registered = await request("/auth/register", {
      method: "POST", body: { ...credentials, displayName: "Synthetic Candidate" },
    });
    assert.equal(registered.status, 201);
    const signedIn = await request("/auth/login", { method: "POST", body: credentials });
    assert.equal(signedIn.status, 200);
    return { id: (await signedIn.json()).id, cookie: signedIn.headers.get("set-cookie").split(";")[0] };
  }

  return { db, request, candidate };
}

test("application tracker snapshots job metadata, deduplicates retries, and clears a deleted resume link", async (t) => {
  const { db, request, candidate } = await start(t);
  const owner = await candidate();
  const other = await candidate();
  const resume = await db.resume.create({ data: {
    userId: owner.id, fileName: "Synthetic Version.pdf", fileSize: 100, extractedText: "Private resume sentinel",
  } });
  const foreignResume = await db.resume.create({ data: {
    userId: other.id, fileName: "Other.pdf", fileSize: 100, extractedText: "Other data",
  } });
  const job = await db.jobDescription.create({ data: {
    userId: owner.id, title: "Original role", company: "Original company", description: "Private job description",
  } });
  const input = { jobId: job.id, jobSource: "private", requestId: randomUUID() };
  const create = (cookie, body = input, requestOrigin) => request("/applications", { method: "POST", cookie, body, requestOrigin });
  assert.equal((await create(undefined)).status, 401);
  assert.equal((await create(other.cookie)).status, 404);
  assert.equal((await create(owner.cookie, input, "https://unexpected.example.test")).status, 403);
  assert.equal((await create(owner.cookie, { ...input, resumeId: foreignResume.id })).status, 404);

  const [first, retry] = await Promise.all([create(owner.cookie), create(owner.cookie)]);
  assert.equal(first.status, 200);
  assert.equal(retry.status, 200);
  const { id } = await first.json();
  assert.deepEqual(await retry.json(), { id });
  const path = `/applications/${id}`;
  const patch = (cookie, body) => request(path, { method: "PATCH", cookie, body });
  assert.equal((await create(owner.cookie, { ...input, resumeId: resume.id })).status, 409);
  assert.equal((await patch(owner.cookie, { stage: "offer" })).status, 400);
  assert.equal((await patch(owner.cookie, { resumeId: foreignResume.id })).status, 404);
  assert.equal((await patch(other.cookie, { stage: "interview" })).status, 404);
  assert.equal((await request(path, { method: "DELETE", cookie: other.cookie })).status, 404);
  assert.deepEqual(await (await request("/applications", { cookie: other.cookie })).json(), []);

  const updated = await patch(owner.cookie, { stage: "interview", resumeId: resume.id });
  assert.equal(updated.status, 200);
  const record = await updated.json();
  assert.equal(record.resume.fileName, resume.fileName);
  assert.equal(record.stage, "interview");
  assert.doesNotMatch(JSON.stringify(record), /Private resume sentinel/);

  const archive = `/resumes/${resume.id}/archive`;
  assert.equal((await request(archive, { method: "POST", cookie: owner.cookie })).status, 204);
  const [afterArchive] = await (await request("/applications", { cookie: owner.cookie })).json();
  assert.deepEqual(afterArchive.resume, record.resume);
  assert.equal((await request(archive, { method: "DELETE", cookie: owner.cookie })).status, 204);
  const [afterRestore] = await (await request("/applications", { cookie: owner.cookie })).json();
  assert.deepEqual(afterRestore.resume, record.resume);

  await db.jobDescription.update({ where: { id: job.id }, data: { title: "Changed role", company: null } });
  await db.jobDescription.delete({ where: { id: job.id } });
  assert.equal((await request(`/resumes/${resume.id}`, { method: "DELETE", cookie: owner.cookie })).status, 204);
  const list = await request("/applications", { cookie: owner.cookie });
  assert.equal(list.headers.get("cache-control"), "private, no-store");
  const [retained] = await list.json();
  assert.equal(retained.jobTitle, "Original role");
  assert.equal(retained.company, "Original company");
  assert.equal(retained.resume, null);
  assert.equal(retained.resumeSelected, true);
  assert.deepEqual(await (await create(owner.cookie)).json(), { id });
  assert.equal((await request(path, { method: "DELETE", cookie: owner.cookie })).status, 204);
  assert.deepEqual(await (await request("/applications", { cookie: owner.cookie })).json(), []);
});

test("interviews and confirmed outcomes are private, with timezone validation and deduplicated reminders", async (t) => {
  const { interviewInstant } = await import("../dist/applications/interview-time.js");
  const { runJobAlerts } = await import("../dist/job-alerts/worker.js");
  assert.equal(interviewInstant("2027-01-01T10:30", "Asia/Kolkata").toISOString(), "2027-01-01T05:00:00.000Z");
  assert.throws(() => interviewInstant("2026-03-08T02:30", "America/New_York"), /skipped or repeated/);
  assert.throws(() => interviewInstant("2026-11-01T01:30", "America/New_York"), /skipped or repeated/);
  const { db, request, candidate } = await start(t);
  const owner = await candidate();
  const other = await candidate();
  const job = await db.jobDescription.create({ data: {
    userId: owner.id, title: "Interview role", description: "Synthetic interview",
  } });
  const created = await request("/applications", {
    method: "POST", cookie: owner.cookie, body: { jobId: job.id, jobSource: "private", requestId: randomUUID() },
  });
  const { id } = await created.json();
  const path = `/applications/${id}`;
  const patch = (cookie, body) => request(path, { method: "PATCH", cookie, body });
  const interview = { local: new Date(Date.now() + 3_600_000).toISOString().slice(0, 16), timezone: "UTC", notes: "private note" };
  assert.equal((await patch(other.cookie, { interview })).status, 404);
  assert.equal((await patch(owner.cookie, { interview: { ...interview, timezone: "invalid-zone" } })).status, 400);
  assert.equal((await patch(owner.cookie, { interview })).status, 200);
  assert.equal((await runJobAlerts(db)).interviews, 0);
  const search = await db.savedJobSearch.create({ data: { userId: owner.id, name: "Reminder opt in",
    deadlineReminders: true, filters: {}, timezone: "UTC" } });
  assert.equal((await runJobAlerts(db)).interviews, 1);
  assert.equal((await runJobAlerts(db)).interviews, 0);
  const notifications = () => request("/notifications", { cookie: owner.cookie }).then((response) => response.json());
  assert.equal((await notifications()).items[0].title, "Interview approaching");
  assert.doesNotMatch(JSON.stringify(await notifications()), /private note/);
  await db.savedJobSearch.update({ where: { id: search.id }, data: { deadlineReminders: false } });
  assert.deepEqual((await notifications()).items, []);
  await db.savedJobSearch.update({ where: { id: search.id }, data: { deadlineReminders: true } });
  assert.equal((await patch(owner.cookie, { interview: null, outcome: "offer_received" })).status, 200);
  assert.deepEqual((await notifications()).items, []);
  assert.equal((await request(`${path}/history`, { cookie: other.cookie })).status, 404);
  const history = await request(`${path}/history`, { cookie: owner.cookie }).then((response) => response.json());
  assert.equal(history.filter(({ kind }) => kind === "interview").length, 2);
  assert.equal(history.find(({ kind }) => kind === "outcome").details.to, "offer_received");
  assert.doesNotMatch(JSON.stringify(history), /private note/);
});
