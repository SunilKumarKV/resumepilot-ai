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
async function setup(t, overrides = {}) {
  const configuration = { AI_PROVIDER: "fake", AI_TIMEOUT_MS: "150", ...overrides };
  const previous = Object.fromEntries(Object.keys(configuration).map((key) => [key, process.env[key]]));
  Object.assign(process.env, configuration);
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
    if (body !== undefined && !(body instanceof FormData)) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), { method, headers, body: body instanceof FormData ? body : JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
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
  const version = await request(`${path}/versions`, { cookie: owner.cookie, method: "POST", body: { revision: draft.revision + 1 } });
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

test("builder snapshots survive edits and restore, with selectable PDF and re-importable DOCX", async (t) => {
  const { request, owner, other, resume } = await setup(t);
  const create = (cookie, body) => request("/resume-editor", { method: "POST", cookie, body });
  assert.equal((await create(other.cookie, { action: "import", sourceId: resume.id })).status, 404);
  const blank = await create(owner.cookie, { action: "blank" });
  assert.equal(blank.status, 201);
  const blankId = (await blank.json()).id;
  const blankContent = await (await request(`/resume-editor/${blankId}`, { cookie: owner.cookie })).json();
  assert.equal(blankContent.title, "Untitled resume");
  assert.ok(Object.values(blankContent.sections).every((entries) => !entries.length));

  const created = await create(owner.cookie, { action: "import", sourceId: resume.id });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const path = `/resume-editor/${id}`;
  const draft = await (await request(path, { cookie: owner.cookie })).json();
  assert.equal(draft.sections.projects[0].name, facts.title);
  const body = { revision: draft.revision, title: "Synthetic version one", summary: "Portfolio https://example.test/work",
    order: ["projects", "skills"], settings: { template: "modern", typography: "large", accent: "teal" },
    sections: { ...draft.sections, skills: [{ name: "TypeScript", details: null, bullets: [] }] } };
  const patch = (body) => request(path, { method: "PATCH", cookie: owner.cookie, body });
  const publish = (revision) => request(`${path}/versions`, { method: "POST", cookie: owner.cookie, body: { revision } });
  assert.equal((await patch(body)).status, 200);
  assert.equal((await patch(body)).status, 409);
  assert.equal((await publish(0)).status, 409);
  const firstReply = await publish(1);
  assert.equal(firstReply.status, 201);
  const first = await firstReply.json();
  const firstPath = `/resume-editor/${first.id}`;
  assert.equal((await request(firstPath, { method: "PATCH", cookie: owner.cookie, body })).status, 409);
  assert.equal((await request(`/resumes/${first.id}/analysis`, { method: "POST", cookie: owner.cookie, body: { provider: "fake", consent: true } })).status, 409);
  assert.equal((await request(`${firstPath}/docx`, { cookie: other.cookie })).status, 404);
  assert.equal((await request(`${firstPath}/restore`, { method: "POST", cookie: other.cookie })).status, 404);
  assert.equal((await create(other.cookie, { action: "duplicate", sourceId: first.id })).status, 404);
  assert.equal((await patch({ ...body, revision: 1, title: "Synthetic version two", order: ["skills", "projects"] })).status, 200);
  assert.equal((await publish(2)).status, 201);
  const restore = await request(`${firstPath}/restore`, { method: "POST", cookie: owner.cookie });
  assert.equal(restore.status, 201);
  const restored = await restore.json();
  assert.notEqual(restored.id, first.id);
  const restoredDraft = await (await request(`/resume-editor/${restored.id}`, { cookie: owner.cookie })).json();
  assert.deepEqual(restoredDraft.order, body.order);
  assert.deepEqual(restoredDraft.settings, body.settings);
  assert.equal(restoredDraft.title, body.title);
  const copied = await create(owner.cookie, { action: "duplicate", sourceId: first.id });
  const copy = await (await request(`/resume-editor/${(await copied.json()).id}`, { cookie: owner.cookie })).json();
  assert.equal(copy.immutable, false);
  assert.deepEqual(copy.sections, body.sections);

  const pdf = await request(`${firstPath}/pdf`, { cookie: owner.cookie });
  assert.equal(pdf.status, 200);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdfTask = getDocument({ data: new Uint8Array(await pdf.arrayBuffer()), useSystemFonts: true });
  try {
    const doc = await pdfTask.promise;
    const page = await doc.getPage(1);
    const text = (await page.getTextContent()).items.map(({ str }) => str).join(" ");
    assert.match(text, /Synthetic version one.*Projects.*Campus timetable app.*Skills.*TypeScript/u);
    assert.doesNotMatch(text, /Synthetic version two/u);
    assert.ok((await page.getAnnotations()).some(({ url }) => url === "https://example.test/work"));
  } finally {
    await pdfTask.destroy();
  }

  const word = await request(`${firstPath}/docx`, { cookie: owner.cookie });
  assert.equal(word.status, 200);
  assert.equal(word.headers.get("cache-control"), "private, no-store");
  const wordBytes = await word.arrayBuffer();
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(wordBytes);
  assert.match(await zip.file("word/_rels/document.xml.rels").async("string"), /https:\/\/example\.test\/work/u);
  const form = new FormData();
  form.set("file", new Blob([wordBytes]), "older-version.docx");
  const uploaded = await request("/resumes", { method: "POST", cookie: owner.cookie, body: form });
  assert.equal(uploaded.status, 201);
  const reimported = await (await request(`/resumes/${(await uploaded.json()).id}`, { cookie: owner.cookie })).json();
  assert.match(reimported.extractedText, /Synthetic version one[\s\S]*Projects[\s\S]*Campus timetable app[\s\S]*Skills[\s\S]*TypeScript/u);
});

test("shared versions are pinned, expiring, revocable and limited to their public fields", async (t) => {
  const { request, owner, other, resume, db } = await setup(t);
  const consent = await request(`/resumes/${resume.id}/analysis`, { method: "POST", cookie: owner.cookie, body: { consent: true, provider: "fake" } });
  assert.equal(consent.status, 200);
  const event = await db.privacyEvent.findFirstOrThrow({ where: { userId: owner.id, action: "consent_fake_resume" } });
  assert.equal(event.policy, "2026-12-17.1");
  assert.deepEqual(Object.keys(event).sort(), ["action", "createdAt", "id", "policy", "userId"]);
  const path = `/resume-editor/${resume.id}`;
  const createVersion = await request(`${path}/versions`, { cookie: owner.cookie, method: "POST", body: { revision: 0 } });
  assert.equal(createVersion.status, 201);
  const version = await createVersion.json();
  const shares = `/resume-editor/${version.id}/shares`;
  const create = (cookie, download = false, target = shares) => request(target, {
    method: "POST", cookie, body: { hours: 1, download, confirmed: true },
  });
  assert.equal((await create(other.cookie)).status, 404);
  assert.equal((await create(owner.cookie, false, `${path}/shares`)).status, 400);
  const issued = await (await create(owner.cookie)).json();
  assert.match(issued.token, /^[A-Za-z0-9_-]{43}$/u);
  const record = await db.resumeShare.findUniqueOrThrow({ where: { id: issued.id } });
  assert.notEqual(record.digest, issued.token);
  assert.equal(record.digest.length, 64);
  const list = await request(shares, { cookie: owner.cookie });
  assert.ok(!(await list.text()).includes(issued.token));
  const view = (token) => request("/shared-resume/view", { method: "POST", body: { token } });
  const download = (token, format = "pdf") => request("/shared-resume/download", { method: "POST", body: { token, format } });
  const reply = await view(issued.token);
  assert.match(reply.headers.get("cache-control"), /no-store/u);
  assert.equal(reply.headers.get("referrer-policy"), "no-referrer");
  const original = await reply.json();
  assert.deepEqual(Object.keys(original).sort(), ["content", "download", "expiresAt"]);
  assert.deepEqual(Object.keys(original.content).sort(), ["order", "sections", "settings", "summary", "title"]);
  assert.equal((await download(issued.token)).status, 404);

  const draft = await (await request(path, { cookie: owner.cookie })).json();
  await request(path, { method: "PATCH", cookie: owner.cookie, body: {
    revision: draft.revision, sections: draft.sections, title: "Private draft change",
  } });
  assert.deepEqual(await (await view(issued.token)).json(), original);

  const revoke = (cookie) => request(`${shares}/${issued.id}/revoke`, { method: "POST", cookie });
  assert.equal((await revoke(other.cookie)).status, 404);
  assert.equal((await revoke(owner.cookie)).status, 204);
  assert.equal((await revoke(owner.cookie)).status, 204);
  assert.equal((await view(issued.token)).status, 404);
  const enabled = await (await create(owner.cookie, true)).json();
  assert.equal((await download(enabled.token)).headers.get("content-type"), "application/pdf");
  assert.match((await download(enabled.token, "docx")).headers.get("content-type"), /wordprocessingml/u);
  await db.resumeShare.update({ where: { id: enabled.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await view(enabled.token)).status, 404);
  assert.equal((await download(enabled.token)).status, 404);
  const job = await request("/jobs", { method: "POST", cookie: owner.cookie, body: {
    title: "Synthetic sharing job", description: "Synthetic comparison", requiredSkills: ["Git"],
  } }).then((response) => response.json());
  const selection = { resumeId: version.id, jobId: job.id, jobSource: "private" };
  const comparison = await request("/compare", { method: "POST", cookie: owner.cookie, body: selection }).then((response) => response.json());
  const saved = await request("/saved-analyses", { method: "POST", cookie: owner.cookie, body: {
    ...selection, comparisonToken: comparison.comparisonToken, requestId: randomUUID(),
  } });
  assert.equal(saved.status, 200);
  const report = await saved.json();
  const deleted = await (await create(owner.cookie, true)).json();
  assert.equal((await request(`/resumes/${version.id}`, { method: "DELETE", cookie: owner.cookie })).status, 204);
  assert.equal((await view(deleted.token)).status, 404);
  assert.equal(await db.resumeShare.count({ where: { resumeId: version.id } }), 0);
  assert.equal((await request(`/saved-analyses/${report.id}`, { cookie: owner.cookie })).status, 404);

  const second = await request(`${path}/versions`, { cookie: owner.cookie, method: "POST", body: { revision: 1 } }).then((response) => response.json());
  const whenAccountDeleted = await (await create(owner.cookie, true, `/resume-editor/${second.id}/shares`)).json();
  const deletion = await request("/account", { method: "DELETE", cookie: owner.cookie, body: { currentPassword: "Synthetic-Project-2026" } });
  assert.equal(deletion.status, 204);
  assert.equal((await view(whenAccountDeleted.token)).status, 404);
  assert.equal(await db.resumeShare.count({ where: { resumeId: second.id } }), 0);
});

test("document scan errors reject before parsing and wipe the upload buffer", async () => {
  const { UploadScan } = await import("../dist/resumes/document-scanner.js");
  const { extractUploadedDocument } = await import("../dist/resumes/document-upload.js");
  for (const [fake, code] of [
    [{ async scan() { return "infected"; } }, "unsafe_document"],
    [{ async scan() { throw new Error("private scanner details"); } }, "scanner_unavailable"],
    [null, "scanner_unavailable"],
  ]) {
    const file = { originalname: "test.pdf", buffer: Buffer.from("synthetic invalid parser bytes"), size: 30 };
    await assert.rejects(extractUploadedDocument(new UploadScan(fake, { UPLOAD_SCAN_REQUIRED: true }), file),
      (error) => error.getResponse().code === code);
    assert.ok(file.buffer.every((byte) => byte === 0));
  }
});

test("both upload routes reject an unsafe document or scanner outage without persisting data", async (t) => {
  const { createServer } = await import("node:net");
  let unavailable = false;
  const scanner = createServer((socket) => {
    socket.on("error", () => {});
    if (unavailable) socket.destroy();
    else socket.once("data", () => socket.end("stream: synthetic signature FOUND\0"));
  });
  await new Promise((resolve) => scanner.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => scanner.close(resolve)));
  const { db, owner, request } = await setup(t, {
    CLAMD_HOST: "127.0.0.1", CLAMD_PORT: String(scanner.address().port), UPLOAD_SCAN_REQUIRED: "true",
  });
  const before = await db.resume.count({ where: { userId: owner.id } });
  for (const [mode, status, code] of [[false, 422, "unsafe_document"], [true, 503, "scanner_unavailable"]]) {
    unavailable = mode;
    for (const endpoint of ["/resumes", "/jobs/extract-document"]) {
      const body = new FormData();
      body.set("file", new Blob(["Synthetic content that would fail PDF parsing"]), "fixture.pdf");
      const reply = await request(endpoint, { cookie: owner.cookie, method: "POST", body });
      assert.equal(reply.status, status);
      assert.equal((await reply.json()).code, code);
    }
  }
  assert.equal(await db.resume.count({ where: { userId: owner.id } }), before);
  assert.equal(await db.jobDescription.count({ where: { userId: owner.id } }), 0);
});
