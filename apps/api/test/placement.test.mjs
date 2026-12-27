import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { FakeResumeProvider } from "../dist/analysis/providers.js";
import { emptyExtraction } from "../dist/analysis/schema.js";
import { nextDigest } from "../dist/job-alerts/schedule.js";
import { runJobAlerts } from "../dist/job-alerts/worker.js";
import { DatabaseService } from "../dist/database/database.module.js";

async function start(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const emails = [];
  const cellIds = [];
  t.after(async () => {
    try {
      await db.placementCell.deleteMany({ where: { id: { in: cellIds } } });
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
    const email = `placement-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-History-2026" };
    const registered = await request("/auth/register", {
      method: "POST", body: { ...credentials, displayName: "Synthetic Candidate" },
    });
    assert.equal(registered.status, 201);
    const signedIn = await request("/auth/login", { method: "POST", body: credentials });
    assert.equal(signedIn.status, 200);
    return { id: (await signedIn.json()).id, email, cookie: signedIn.headers.get("set-cookie").split(";")[0] };
  }

  async function cell(coordinator) {
    const created = await db.placementCell.create({ data: { slug: randomUUID(), name: "Synthetic College",
      memberships: { create: { userId: coordinator.id, role: "coordinator" } },
    } });
    cellIds.push(created.id);
    return created.id;
  }

  function send(user, method, path, body, requestOrigin) {
    return request(path, { cookie: user?.cookie, method, body, requestOrigin });
  }

  async function invite(coordinator, cellId, email) {
    const reply = await send(coordinator, "POST", `/placement/cells/${cellId}/invitations`, { email });
    assert.equal(reply.status, 201);
    return reply.json();
  }

  return { db, candidate, cell, send, invite };
}

test("email-bound invitations store digests, expire, revoke, and redeem only once under concurrency", async (t) => {
  const { db, candidate, cell, send, invite } = await start(t);
  const coordinator = await candidate();
  const student = await candidate();
  const stranger = await candidate();
  const cellId = await cell(coordinator);
  const base = `/placement/cells/${cellId}/invitations`;
  const active = await invite(coordinator, cellId, ` ${student.email.toUpperCase()} `);
  const stored = await db.placementInvitation.findUniqueOrThrow({ where: { id: active.id } });
  assert.equal(stored.email, student.email);
  assert.match(stored.tokenDigest, /^[a-f0-9]{64}$/);
  assert.notEqual(stored.tokenDigest, active.token);
  const listed = await (await send(coordinator, "GET", base)).json();
  assert.ok(!JSON.stringify(listed).includes(active.token));
  assert.ok(!JSON.stringify(listed).includes(stored.tokenDigest));
  assert.equal((await send(stranger, "GET", base)).status, 404);
  assert.equal((await send(stranger, "POST", "/placement/join", { token: active.token })).status, 404);
  assert.equal((await send(student, "POST", "/placement/join", { token: active.token }, "https://other.example.test")).status, 403);

  const expired = await invite(coordinator, cellId, student.email);
  await db.placementInvitation.update({ where: { id: expired.id }, data: { expiresAt: new Date(0) } });
  assert.equal((await send(student, "POST", "/placement/join", { token: expired.token })).status, 404);
  const revoked = await invite(coordinator, cellId, student.email);
  assert.equal((await send(coordinator, "DELETE", `${base}/${revoked.id}`)).status, 204);
  assert.equal((await send(student, "POST", "/placement/join", { token: revoked.token })).status, 404);

  const results = await Promise.all([1, 2].map(() => send(student, "POST", "/placement/join", { token: active.token })));
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 404]);
  assert.equal(await db.placementMembership.count({ where: { cellId, userId: student.id, role: "student" } }), 1);
  assert.equal((await send(coordinator, "DELETE", `${base}/${active.id}`)).status, 404);
});

test("campus jobs and shared summaries stay scoped, and revocation, deletion and membership loss end access", async (t) => {
  const { db, candidate, cell, send, invite } = await start(t);
  const coordinator = await candidate();
  const student = await candidate();
  const outsider = await candidate();
  const cellId = await cell(coordinator);
  const otherCellId = await cell(outsider);
  const invitation = await invite(coordinator, cellId, student.email);
  assert.equal((await send(student, "POST", "/placement/join", { token: invitation.token })).status, 200);
  const base = `/placement/cells/${cellId}`;
  const otherBase = `/placement/cells/${otherCellId}`;
  const jobInput = { title: "Campus Developer placement@example.test", description: "Private listing context", requiredSkills: ["JS", "Git"] };
  assert.equal((await send(student, "POST", `${base}/jobs`, jobInput)).status, 404);
  const created = await send(coordinator, "POST", `${base}/jobs`, jobInput);
  assert.equal(created.status, 201);
  const { id: jobId } = await created.json();
  assert.equal((await send(coordinator, "PUT", `${base}/jobs/${jobId}`, { ...jobInput, company: "Campus employer" })).status, 200);
  const statusPath = `${base}/jobs/${jobId}/status`;
  assert.equal((await send(student, "PATCH", statusPath, { status: "published" })).status, 404);
  assert.equal((await send(outsider, "PATCH", `${otherBase}/jobs/${jobId}/status`, { status: "published" })).status, 404);
  assert.deepEqual(await (await send(student, "GET", "/campus-jobs")).json(), []);
  assert.equal((await send(coordinator, "PATCH", statusPath, { status: "published" })).status, 200);
  const live = await (await send(student, "GET", "/live-jobs")).json();
  assert.equal(live.listings[0].id, jobId);
  assert.deepEqual((await (await send(outsider, "GET", "/live-jobs")).json()).listings, []);
  const expired = await db.campusJob.create({ data: {
    cellId, title: "Expired listing", description: "Synthetic", status: "published", closingDate: new Date("2020-01-01"),
  } });
  assert.deepEqual((await (await send(student, "GET", "/live-jobs")).json()).listings.map(({ id }) => id), [jobId]);
  assert.equal((await send(coordinator, "PATCH", `${base}/jobs/${expired.id}/status`, { status: "published" })).status, 400);
  await send(coordinator, "GET", `${base}/jobs`);
  assert.equal((await db.campusJob.findUnique({ where: { id: expired.id } })).status, "closed");
  const listings = await send(student, "GET", "/campus-jobs");
  assert.equal(listings.headers.get("cache-control"), "private, no-store");
  assert.equal((await listings.json())[0].cell.name, "Synthetic College");
  assert.deepEqual(await (await send(outsider, "GET", "/campus-jobs")).json(), []);

  const resume = await db.resume.create({ data: {
    userId: student.id, fileName: "Private campus resume.pdf", fileSize: 100,
    extractedText: "Raw resume sentinel; student-contact@example.test",
    analysis: { create: { extraction: {
      ...emptyExtraction(),
      skills: [{ name: "JS", details: null, sourceExcerpt: "Candidate evidence excerpt" }],
    } } },
  } });
  const outsideResume = await db.resume.create({ data: {
    userId: outsider.id, fileName: "Other campus resume.pdf", fileSize: 100, extractedText: "Synthetic",
  } });
  const selection = { resumeId: resume.id, jobId, jobSource: "campus" };
  assert.equal((await send(outsider, "POST", "/applications", { jobId, jobSource: "campus", requestId: randomUUID() })).status, 404);
  assert.equal((await send(student, "POST", "/applications", { jobId, jobSource: "campus", requestId: randomUUID() })).status, 200);
  const tracked = await (await send(student, "GET", "/applications")).json();
  assert.equal(tracked[0].campusName, "Synthetic College");
  assert.equal(tracked[0].sample, false);
  const dashboard = await (await send(student, "GET", "/dashboard/summary")).json();
  assert.equal(dashboard.counts.liveApplications, 1);

  assert.equal((await send(outsider, "POST", "/compare", { ...selection, resumeId: outsideResume.id })).status, 404);
  assert.equal((await send(student, "POST", "/compare", { ...selection, resumeId: outsideResume.id })).status, 404);
  const comparisonResponse = await send(student, "POST", "/compare", selection);
  assert.equal(comparisonResponse.status, 200);
  const comparison = await comparisonResponse.json();
  assert.equal(comparison.score, 50);
  const save = await send(student, "POST", "/saved-analyses", {
    ...selection, comparisonToken: comparison.comparisonToken, requestId: randomUUID(),
  });
  assert.equal(save.status, 200);
  const { id } = await save.json();
  const ownerPath = `/saved-analyses/${id}`;
  const sharedPath = `${base}/reports/${id}`;
  const previewPath = `/placement/reports/${id}/sharing`;
  const grantPath = `${previewPath}/${cellId}`;
  assert.equal((await send(coordinator, "GET", sharedPath)).status, 404);
  assert.equal((await send(coordinator, "GET", previewPath)).status, 404);
  assert.equal((await send(student, "PUT", `${previewPath}/${otherCellId}`)).status, 404);

  const preview = await (await send(student, "GET", previewPath)).json();
  assert.deepEqual(preview.cells, [{ id: cellId, name: "Synthetic College", shared: false }]);
  assert.equal((await send(student, "PUT", grantPath)).status, 204);
  const shared = await send(coordinator, "GET", sharedPath);
  assert.equal(shared.status, 200);
  assert.equal(shared.headers.get("cache-control"), "private, no-store");
  const summary = await shared.json();
  assert.deepEqual(summary, preview.preview);
  assert.deepEqual(Object.keys(summary).sort(), ["components", "gaps", "jobTitle", "reportDate", "score", "scoringVersion"]);
  assert.deepEqual(Object.keys(summary.components.required).sort(), ["applicableWeight", "baseWeight", "matched", "rawPoints", "total"]);
  assert.doesNotMatch(JSON.stringify(summary), /Candidate evidence excerpt|Raw resume sentinel|Private campus resume|@example\.test|sourceExcerpt|studentId|Private listing context/);
  assert.equal((await send(outsider, "GET", sharedPath)).status, 404);
  assert.equal((await send(outsider, "GET", `${otherBase}/reports/${id}`)).status, 404);
  assert.equal((await send(coordinator, "GET", ownerPath)).status, 404);
  assert.equal((await send(coordinator, "GET", `${ownerPath}/pdf`)).status, 404);
  assert.equal((await send(coordinator, "GET", `/resumes/${resume.id}`)).status, 404);

  assert.equal((await send(coordinator, "PATCH", statusPath, { status: "closed" })).status, 200);
  assert.deepEqual(await (await send(student, "GET", "/campus-jobs")).json(), []);
  assert.equal((await send(student, "POST", "/compare", selection)).status, 404);
  const retained = await (await send(student, "GET", ownerPath)).json();
  assert.equal(retained.score, 50);
  assert.equal(retained.canRunAgain, false);
  assert.equal((await send(student, "GET", `${ownerPath}/pdf`)).status, 200);

  assert.equal((await send(student, "DELETE", grantPath)).status, 204);
  assert.equal((await send(coordinator, "GET", sharedPath)).status, 404);
  assert.equal((await send(student, "PUT", grantPath)).status, 204);
  await db.placementMembership.delete({ where: { cellId_userId: { cellId, userId: coordinator.id } } });
  assert.equal((await send(coordinator, "GET", sharedPath)).status, 404);
  await db.placementMembership.create({ data: { cellId, userId: coordinator.id, role: "coordinator" } });
  assert.equal((await send(coordinator, "DELETE", `${base}/students/${student.id}`)).status, 204);
  assert.equal((await send(coordinator, "GET", sharedPath)).status, 404);
  assert.equal((await send(student, "PUT", grantPath)).status, 404);
  const rejoin = await invite(coordinator, cellId, student.email);
  assert.equal((await send(student, "POST", "/placement/join", { token: rejoin.token })).status, 200);
  assert.equal((await send(coordinator, "GET", sharedPath)).status, 404);
  assert.equal((await send(student, "PUT", grantPath)).status, 204);
  assert.equal((await send(student, "DELETE", ownerPath)).status, 204);
  assert.equal((await send(coordinator, "GET", sharedPath)).status, 404);
});

test("live discovery pages only open campus listings and retains supplied metadata", async (t) => {
  const { db, candidate, cell, send } = await start(t);
  const coordinator = await candidate();
  const student = await candidate();
  const cellId = await cell(coordinator);
  await db.placementMembership.create({ data: { cellId, userId: student.id, role: "student" } });
  const path = `/placement/cells/${cellId}/jobs`;
  const fields = {
    title: "Synthetic Developer", description: "Synthetic details", company: "Example Studio", location: "Bengaluru",
    workMode: "Hybrid", employmentType: "Internship", postingDate: "2025-12-01",
    applicationUrl: "https://careers.example.test/jobs/123", minimumExperienceYears: 0,
  };
  assert.equal((await send(coordinator, "POST", path, { ...fields, applicationUrl: "javascript:alert(1)" })).status, 400);
  assert.equal((await send(coordinator, "POST", path, { ...fields, closingDate: "2025-11-30" })).status, 400);
  const response = await send(coordinator, "POST", path, fields);
  assert.equal(response.status, 201);
  const job = await response.json();
  assert.equal(job.minimumExperienceYears, 0);
  assert.equal(job.closingDate, null);
  assert.equal(job.postingDate, "2025-12-01T00:00:00.000Z");
  assert.equal(job.applicationUrl, fields.applicationUrl);
  assert.equal(job.workMode, "Hybrid");
  assert.equal(job.employmentType, "Internship");
  assert.equal((await send(coordinator, "PATCH", `${path}/${job.id}/status`, { status: "published" })).status, 200);
  await db.campusJob.createMany({ data: Array.from({ length: 12 }, (_, i) => ({
    cellId, title: `Synthetic role ${i}`, description: "Synthetic", status: "published",
  })) });
  const first = await (await send(student, "GET", "/live-jobs")).json();
  const second = await (await send(student, "GET", `/live-jobs?after=${first.next}`)).json();
  assert.equal(first.listings.length, 12);
  assert.equal(second.listings.length, 1);
  assert.equal(second.next, null);
  assert.equal(new Set([...first.listings, ...second.listings].map(({ id }) => id)).size, 13);
});

test("live filters and recommendations scope access and rank all eligible results before pagination", async (t) => {
  const { db, candidate, cell, send } = await start(t);
  const student = await candidate();
  const coordinator = await candidate();
  const other = await candidate();
  const cellId = await cell(coordinator);
  const otherCell = await cell(other);
  await db.placementMembership.create({ data: { cellId, userId: student.id, role: "student" } });
  const saved = await send(student, "PATCH", "/profile", {
    targetRoles: ["Analyst"], preferredLocations: ["Pune"], preferredWorkModes: ["Remote"], preferredEmploymentTypes: ["Internship"],
  });
  assert.equal(saved.status, 200);
  assert.deepEqual((await (await send(other, "GET", "/profile")).json()).preferredLocations, []);
  const resume = await db.resume.create({ data: {
    userId: student.id, fileName: "Synthetic.pdf", fileSize: 1, extractedText: "Excel",
    analysis: { create: { extraction: { ...emptyExtraction(), skills: [{ name: "Excel", details: null, sourceExcerpt: "Excel" }] } } },
  } });
  const base = { cellId, title: "Operations Analyst", company: "Example Studio", description: "Synthetic",
    location: "Pune", workMode: "Remote", employmentType: "Internship", minimumExperienceYears: 0, status: "published" };
  const dates = (date) => new Date(date);
  await db.campusJob.createMany({ data: Array.from({ length: 13 }, (_, i) => ({
    ...base, title: `Operations Analyst ${i}`, requiredSkills: ["Writing"], postingDate: dates("2025-01-01"),
  })) });
  const latest = await db.campusJob.create({ data: { ...base, requiredSkills: ["Excel"], postingDate: dates("2025-03-01") } });
  const earlier = await db.campusJob.create({ data: { ...base, requiredSkills: ["Excel"], postingDate: dates("2025-02-01") } });
  const undated = await db.campusJob.create({ data: { ...base, requiredSkills: ["Excel"] } });
  const sameDate = await db.campusJob.create({ data: { ...base, requiredSkills: ["Excel"], postingDate: dates("2025-03-01") } });
  await db.campusJob.createMany({ data: [
    { ...base, status: "closed", requiredSkills: ["Excel"] },
    { ...base, cellId: otherCell, requiredSkills: ["Excel"] },
    { ...base, workMode: null, requiredSkills: ["Excel"] },
    { ...base, title: "Unscorable", minimumExperienceYears: null },
  ] });
  const query = "workMode=remote&location=pune&employmentType=internship&experience=entry";
  const found = await send(student, "GET", `/live-jobs?${query}&q=excel&postedSince=2025-02-01`);
  assert.equal(found.status, 200);
  assert.deepEqual((await found.json()).listings.map(({ id }) => id).sort(), [latest.id, earlier.id, sameDate.id].sort());
  const company = await send(student, "GET", "/live-jobs?q=example%20studio");
  const firstCatalog = await company.json();
  assert.equal(firstCatalog.listings.length, 12);
  const nextCatalog = await (await send(student, "GET", `/live-jobs?q=example%20studio&after=${firstCatalog.next}`)).json();
  assert.ok(nextCatalog.listings.every(({ id }) => !firstCatalog.listings.some((row) => row.id === id)));
  assert.deepEqual((await (await send(other, "GET", "/live-jobs")).json()).listings, []);

  const endpoint = `/live-recommendations?resumeId=${resume.id}`;
  assert.equal((await send(other, "GET", endpoint)).status, 404);
  const first = await (await send(student, "GET", `${endpoint}&${query}`)).json();
  assert.deepEqual(first.matches.slice(0, 4).map(({ id }) => id),
    [...[latest.id, sameDate.id].sort(), earlier.id, undated.id]);
  assert.deepEqual(first.matches[0].matchingPreferences, ["Analyst", "Pune", "Remote", "Internship"]);
  assert.equal(first.nextPage, 2);
  const next = await (await send(student, "GET", `${endpoint}&${query}&page=2`)).json();
  assert.ok(next.matches.length > 0 && next.matches.every(({ score }) => score === 0));
  const compared = await (await send(student, "POST", "/compare", { resumeId: resume.id, jobId: latest.id, jobSource: "campus" })).json();
  assert.equal(compared.score, first.matches[0].score);
  const unscorable = await (await send(student, "GET", `${endpoint}&q=unscorable`)).json();
  assert.equal(unscorable.eligibleCount, 1);
  assert.equal(unscorable.scorableCount, 0);
});

test("shortlists visible jobs, ranks tied resumes and saves grounded wording separately", async (t) => {
  t.mock.method(FakeResumeProvider.prototype, "tailor", async ({ facts }) => ({ summary: facts[0].id, bullets: [] }));
  const { db, candidate, cell, send } = await start(t);
  const student = await candidate();
  const outsider = await candidate();
  const cellId = await cell(outsider);
  const isolated = await cell(student);
  await db.placementMembership.create({ data: { cellId, userId: student.id, role: "student" } });
  const makeJob = (owner, requiredSkills, status = "published") => db.campusJob.create({ data: {
    cellId: owner, status, title: "Synthetic developer", description: "Synthetic", requiredSkills,
  } });
  const [job, empty, restricted, closed] = await Promise.all([
    makeJob(cellId, ["JavaScript", "Git"]), makeJob(cellId, []), makeJob(isolated, ["JS"]), makeJob(cellId, ["JS"], "closed"),
  ]);
  const extraction = { ...emptyExtraction(), skills: [{ name: "JS", details: null, sourceExcerpt: "Skills: JS" }] };
  const makeResume = (userId) => db.resume.create({ data: {
    userId, fileName: "Synthetic.pdf", fileSize: 100, extractedText: "Skills: JS",
    analysis: { create: { extraction } },
  } });
  const [resume, second, foreign] = await Promise.all([makeResume(student.id), makeResume(student.id), makeResume(outsider.id)]);
  const post = (path, body, user = student) => send(user, "POST", path, body);
  const selection = { resumeId: resume.id, jobId: job.id, jobSource: "campus" };
  const single = await (await post("/compare", selection)).json();
  const shortlist = await post("/compare-jobs", { resumeId: resume.id, jobIds: [job.id, empty.id] });
  assert.equal(shortlist.status, 200);
  assert.equal(shortlist.headers.get("cache-control"), "private, no-store");
  const comparisons = await shortlist.json();
  assert.equal(comparisons[0].result.score, single.score);
  assert.equal(comparisons[1].result.score, null);
  assert.equal((await post("/compare-jobs", { resumeId: resume.id, jobIds: [job.id, job.id.toUpperCase()] })).status, 400);
  for (const unavailable of [closed, restricted]) {
    const response = await post("/compare-jobs", { resumeId: resume.id, jobIds: [job.id, unavailable.id] });
    assert.equal(response.status, 404);
    assert.match((await response.json()).message, /position 2/);
  }

  const versions = { jobId: job.id, jobSource: "campus", resumeIds: [resume.id, second.id] };
  const ranked = await (await post("/rank-resumes", versions)).json();
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].result.score, single.score);
  assert.ok(ranked.every(({ tied }) => tied));
  assert.deepEqual(ranked.map(({ result }) => result.resume.id), [resume.id, second.id].sort());
  assert.ok(!JSON.stringify(ranked).includes("extractedText"));
  assert.equal((await post("/rank-resumes", { ...versions, resumeIds: [resume.id, foreign.id] })).status, 404);

  const savedReport = await post("/saved-analyses", { ...selection, comparisonToken: single.comparisonToken, requestId: randomUUID() });
  assert.equal(savedReport.status, 200);
  const reportPath = `/saved-analyses/${(await savedReport.json()).id}`;
  const originalReport = await (await send(student, "GET", reportPath)).json();

  const draftPath = `/resumes/${resume.id}/analysis/tailoring`;
  const draftInput = { jobId: job.id, jobSource: "campus", provider: "fake", consent: true };
  const provider = FakeResumeProvider.prototype.tailor;
  assert.equal((await post(draftPath, draftInput, outsider)).status, 404);
  assert.equal((await post(draftPath, { ...draftInput, jobId: restricted.id })).status, 404);
  assert.equal(provider.mock.callCount(), 0);
  const draft = await post(draftPath, draftInput);
  assert.equal(draft.status, 200);
  const { revision, suggestions } = await draft.json();
  const { factId, kind } = suggestions[0];
  const stored = await post(`${draftPath}/save`, {
    jobId: job.id, jobSource: "campus", revision, suggestions: [{ kind, factId, text: "Familiar with JavaScript." }],
  });
  assert.equal(stored.status, 201);
  const { id } = await stored.json();
  assert.notEqual(id, resume.id);
  const detail = await (await send(student, "GET", `/resumes/${id}`)).json();
  assert.equal(detail.sourceResumeId, resume.id);
  assert.equal(detail.tailoring.suggestions[0].text, "Familiar with JavaScript.");
  assert.equal(detail.extractedText, resume.extractedText);
  assert.equal((await (await post("/compare", { ...selection, resumeId: id })).json()).score, single.score);
  assert.equal((await db.resume.findUnique({ where: { id: resume.id } })).tailoring, null);
  assert.deepEqual((await (await send(student, "GET", reportPath)).json()).snapshot, originalReport.snapshot);

  provider.mock.mockImplementation(async () => ({ summary: "unsupported", bullets: ["invented result 99%"] }));
  assert.equal((await post(draftPath, draftInput)).status, 503);
  provider.mock.mockImplementation(async () => ({ bullets: [] }));
  assert.equal((await post(draftPath, draftInput)).status, 503);
  assert.equal(await db.resume.count({ where: { userId: student.id } }), 3);
});

test("job digests schedule 9 a.m. in the chosen timezone across daylight-saving changes", () => {
  const friday = new Date("2026-03-06T14:00:00Z");
  assert.equal(nextDigest(friday, "weekly", "America/New_York").toISOString(), "2026-03-13T13:00:00.000Z");
  assert.equal(nextDigest(friday, "daily", "Asia/Kolkata").toISOString(), "2026-03-07T03:30:00.000Z");
  assert.equal(nextDigest(new Date("2026-10-31T18:00:00Z"), "daily", "America/New_York").toISOString(), "2026-11-01T14:00:00.000Z");
});

test("saved searches round-trip filters and alert only for new visible matches and opted-in deadlines", async (t) => {
  const { db, candidate, cell, send } = await start(t);
  const student = await candidate();
  const outsider = await candidate();
  const cellId = await cell(outsider);
  const otherCell = await cell(student);
  await db.placementMembership.create({ data: { cellId, userId: student.id, role: "student" } });
  const searches = "/saved-job-searches";
  const inbox = async (user = student) => (await send(user, "GET", "/job-notifications")).json();
  const filters = { q: "  SQL  ", workMode: "Remote; Hybrid", location: "  Bengaluru ", experience: "entry" };
  const makeJob = (title, details = {}) => db.campusJob.create({ data: {
    cellId, title, description: "Synthetic", status: "published", requiredSkills: ["SQL"],
    location: "Bengaluru", workMode: "Remote", minimumExperienceYears: 0, ...details,
  } });
  const baseline = await makeJob("Baseline posting");
  const closed = await makeJob("Closed posting", { status: "closed" });
  await makeJob("Inaccessible posting", { cellId: otherCell });
  const created = await send(student, "POST", searches, { name: "SQL roles", filters });
  assert.equal(created.status, 201);
  const first = await created.json();
  assert.deepEqual(first.filters, { q: "SQL", workMode: ["Remote", "Hybrid"], location: ["Bengaluru"], experience: "entry" });
  assert.equal(first.frequency, null);
  assert.equal(first.deadlineReminders, false);
  assert.deepEqual(await inbox(), []);
  assert.deepEqual(await (await send(outsider, "GET", searches)).json(), []);
  assert.equal((await send(outsider, "PATCH", `${searches}/${first.id}`, { name: "Other" })).status, 404);
  assert.equal((await send(outsider, "DELETE", `${searches}/${first.id}`)).status, 404);
  assert.equal((await send(student, "POST", searches, { name: "Invalid", filters: { campus: otherCell } })).status, 400);
  assert.equal((await send(student, "PATCH", `${searches}/${first.id}`, { timezone: "Mars/Olympus" })).status, 400);
  assert.equal((await send(student, "PATCH", `${searches}/${first.id}`, { frequency: "daily" }, "https://another.example.test")).status, 403);
  const second = await (await send(student, "POST", searches, { name: "Overlap", filters: { q: "SQL" } })).json();
  for (const search of [first, second]) {
    const enabled = await send(student, "PATCH", `${searches}/${search.id}`, {
      name: `${search.name} daily`, frequency: "daily", timezone: "Asia/Kolkata",
    });
    assert.equal(enabled.status, 200);
    assert.match((await enabled.json()).nextCheckAt, /T03:30:00\.000Z$/);
    const stored = await db.savedJobSearch.findUniqueOrThrow({ where: { id: search.id } });
    assert.deepEqual(stored.matchedJobIds, [baseline.id]);
  }
  const soon = new Date();
  soon.setUTCHours(0, 0, 0, 0);
  soon.setUTCDate(soon.getUTCDate() + 2);
  const fresh = await makeJob("New matching job", { applicationUrl: "https://careers.example.test/job", closingDate: soon });
  const ignored = await makeJob("Wrong location", { location: "Other", requiredSkills: [] });
  const discovered = await send(student, "GET", "/live-jobs?q=SQL&workMode=Remote%3BHybrid&location=Bengaluru&experience=entry");
  assert.deepEqual((await discovered.json()).listings.map(({ id }) => id).sort(), [baseline.id, fresh.id].sort());
  assert.equal((await send(outsider, "GET", `/live-jobs/${fresh.id}`)).status, 404);
  assert.equal((await send(student, "GET", `/live-jobs/${closed.id}`)).status, 404);

  await db.savedJobSearch.updateMany({ where: { userId: student.id }, data: { nextCheckAt: new Date(Date.now() - 60_000) } });
  const results = await Promise.all([runJobAlerts(db), runJobAlerts(db)]);
  assert.ok(results.every(({ errors }) => errors === 0));
  assert.equal(results.reduce((total, { digests }) => total + digests, 0), 1);
  assert.deepEqual((await inbox()).map(({ job, kind }) => [job.id, kind]), [[fresh.id, "match"]]);
  assert.deepEqual(await inbox(outsider), []);

  await send(student, "PATCH", `${searches}/${first.id}`, { frequency: null, deadlineReminders: true });
  assert.equal((await inbox()).length, 1);
  await send(student, "PATCH", `${searches}/${second.id}`, { filters: { workMode: "On-site" } });
  assert.deepEqual(await inbox(), []);
  assert.equal((await (await send(student, "GET", searches)).json()).find(({ id }) => id === second.id).filters.workMode[0], "On-site");

  assert.equal((await send(student, "POST", "/applications", {
    jobId: fresh.id, jobSource: "campus", requestId: randomUUID(),
  })).status, 200);
  const [tracked] = await (await send(student, "GET", "/applications")).json();
  assert.equal(tracked.stage, "to_apply");
  assert.equal(tracked.liveListing.applicationUrl, "https://careers.example.test/job");
  const unreviewed = await db.resume.create({ data: {
    userId: student.id, fileName: "Unreviewed.pdf", fileSize: 100, extractedText: "Synthetic",
  } });
  assert.equal((await send(student, "PATCH", `/applications/${tracked.id}`, { resumeId: unreviewed.id })).status, 404);
  assert.equal((await runJobAlerts(db)).deadlines, 1);
  assert.equal((await runJobAlerts(db)).deadlines, 0);
  assert.deepEqual((await inbox()).map(({ kind }) => kind), ["deadline"]);

  await db.campusJob.update({ where: { id: fresh.id }, data: { status: "closed" } });
  assert.deepEqual(await inbox(), []);
  const [historical] = await (await send(student, "GET", "/applications")).json();
  assert.equal(historical.liveListing.availability, "closed");
  assert.equal(historical.liveListing.applicationUrl, null);
  assert.equal(historical.liveListing.sourceUrl, "https://careers.example.test/job");
  assert.equal(historical.jobTitle, "New matching job");
  await db.campusJob.update({ where: { id: fresh.id }, data: { status: "published" } });
  assert.deepEqual((await inbox()).map(({ kind }) => kind), ["deadline"]);
  await db.placementMembership.delete({ where: { cellId_userId: { cellId, userId: student.id } } });
  assert.equal((await send(student, "GET", `/live-jobs/${ignored.id}`)).status, 404);
  assert.deepEqual(await inbox(), []);
  assert.equal((await (await send(student, "GET", "/applications")).json())[0].liveListing, null);
  assert.equal((await send(student, "DELETE", `${searches}/${first.id}`)).status, 204);
});

test("fixture feed sync retries and paginates, keeps omitted rows, and closes only explicit or expired listings", async (t) => {
  const { syncJobSource, SourceUnavailable } = await import("../dist/jobs/sync-source.js");
  const { db, candidate, cell, send } = await start(t);
  const user = await candidate();
  const campusId = await cell(user);
  const provider = `Synthetic ${randomUUID()}`;
  const skill = randomUUID();
  const now = new Date();
  const day = new Date(+now - 86_400_000).toISOString().slice(0, 10);
  const listing = (externalId, fields = {}, status = "open") => ({ externalId, status,
    listing: { title: `Synthetic fixture ${externalId}`, description: "Fixture feed", applicationUrl: "https://jobs.example.test/role",
      requiredSkills: [skill], ...fields } });
  const batch = (listings, nextCursor) => ({ listings, nextCursor, complete: true, errors: [] });
  const adapter = (check) => ({ source: provider, check });
  const restricted = await db.campusJob.create({ data: {
    cellId: campusId, title: "Restricted synthetic fixture", description: "Campus only", status: "published",
  } });
  let tries = 0;
  const feed = adapter(async (_signal, cursor) => {
    if (!cursor && tries++ === 0) throw new SourceUnavailable(1);
    return cursor ? batch([listing("B", { closingDate: day })]) : batch([listing("A"), listing("C")], "next");
  });
  assert.deepEqual(await syncJobSource(db, feed, now), { outcome: "complete", checked: 3, errors: [] });
  assert.equal((await syncJobSource(db, feed, now)).checked, 3);
  const rows = () => db.campusJob.findMany({ where: { provider }, orderBy: { externalId: "asc" } });
  const [a, b, c] = await rows();
  assert.equal(b.status, "closed");
  assert.equal(a.lastCheckedAt.getTime(), +now);
  const matching = await send(user, "GET", `/live-jobs?q=${skill}`);
  assert.ok((await matching.json()).listings.some(({ id }) => id === a.id));
  assert.equal((await send(user, "GET", `/live-jobs/${restricted.id}`)).status, 404);
  assert.equal((await send(user, "GET", `/live-jobs/${b.id}`)).status, 404);
  assert.equal((await send(user, "POST", "/applications", {
    jobId: a.id, jobSource: "campus", requestId: randomUUID(),
  })).status, 200);
  const next = new Date(+now + 1000);
  assert.equal((await syncJobSource(db, adapter(async (_signal, cursor) => {
    if (cursor) throw new Error("Synthetic failure");
    return batch([{ externalId: "A", status: "closed" }], "next");
  }), next)).outcome, "partial");
  const [closed, , retained] = await rows();
  assert.equal(closed.id, a.id);
  assert.equal(closed.status, "closed");
  assert.equal(retained.id, c.id);
  assert.equal(retained.status, "published");
  assert.equal(retained.lastCheckedAt.getTime(), +now);
  const [application] = await (await send(user, "GET", "/applications")).json();
  assert.equal(application.externalSource, provider);
  assert.equal(application.liveListing.availability, "closed");
  assert.equal(application.liveListing.applicationUrl, null);

  let entered;
  let release;
  const started = new Promise((resolve) => { entered = resolve; });
  const paused = new Promise((resolve) => { release = resolve; });
  const inFlight = syncJobSource(db, adapter(async () => {
    entered();
    await paused;
    return batch([]);
  }), now);
  await started;
  try {
    assert.equal((await syncJobSource(db, feed, now)).outcome, "busy");
  } finally {
    release();
    await inFlight;
  }
  await db.campusJob.deleteMany({ where: { provider } });
  await db.jobSyncRun.deleteMany({ where: { provider } });
});
