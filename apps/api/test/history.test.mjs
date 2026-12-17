import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { emptyExtraction } from "../dist/analysis/schema.js";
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
    const email = `history-${randomUUID()}@example.test`;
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

  async function setup(owner) {
    const resume = await db.resume.create({
      data: {
        userId: owner.id, fileName: "Synthetic history resume.pdf", fileSize: 100,
        extractedText: "Skills: JS\nEducation: Synthetic college archive",
        analysis: { create: { extraction: {
          ...emptyExtraction(),
          skills: [{ name: "JS", details: null, sourceExcerpt: "Skills: JS" }],
          education: [{ name: "Synthetic college archive", details: null, sourceExcerpt: "Education: Synthetic college archive" }],
        } } },
      },
    });
    const job = await db.jobDescription.create({
      data: {
        userId: owner.id, title: "Synthetic Developer", description: "Synthetic full job description",
        requiredSkills: ["JavaScript", "Git"], preferredSkills: [], minimumExperienceYears: 0,
      },
    });
    return { resumeId: resume.id, jobId: job.id, jobSource: "private" };
  }

  async function compare(owner, selection) {
    const response = await request("/compare", { method: "POST", cookie: owner.cookie, body: selection });
    assert.equal(response.status, 200);
    return response.json();
  }

  function payload(selection, comparison) {
    return { ...selection, requestId: randomUUID(), comparisonToken: comparison.comparisonToken };
  }

  function save(owner, body) {
    return request("/saved-analyses", { method: "POST", cookie: owner?.cookie, body });
  }

  return { db, request, candidate, setup, compare, payload, save };
}

test("save snapshots the displayed comparison, rejects stale or client-authored results, and deduplicates concurrent retries", async (t) => {
  const { db, request, candidate, setup, compare, payload, save } = await start(t);
  const owner = await candidate();
  const selection = await setup(owner);
  const before = await compare(owner, selection);
  assert.equal(before.score, 50);
  const input = payload(selection, before);

  const malicious = await save(owner, { ...input, score: 100, evidence: ["Browser claim"] });
  assert.equal(malicious.status, 400);
  assert.equal((await save(null, input)).status, 401);
  assert.equal((await request("/saved-analyses", {
    method: "POST", cookie: owner.cookie, body: input, requestOrigin: "https://other.example.test",
  })).status, 403);

  const [first, retry] = await Promise.all([save(owner, input), save(owner, input)]);
  assert.equal(first.status, 200);
  assert.equal(retry.status, 200);
  const { id } = await first.json();
  assert.deepEqual(await retry.json(), { id });
  assert.equal(await db.savedAnalysis.count({ where: { userId: owner.id } }), 1);
  const path = `/saved-analyses/${id}`;
  const report = await request(path, { cookie: owner.cookie });
  assert.equal(report.status, 200);
  assert.equal(report.headers.get("cache-control"), "private, no-store");
  const original = await report.json();
  const { comparisonToken, ...displayed } = before;
  assert.match(comparisonToken, /^[a-f0-9]{64}$/);
  assert.deepEqual(original.snapshot.result, displayed);
  assert.equal(original.snapshot.profile.editVersion, 0);
  assert.deepEqual(original.snapshot.profile.skills, ["JS"]);
  assert.deepEqual(original.snapshot.requirements.requiredSkills, ["JavaScript", "Git"]);
  assert.ok(!JSON.stringify(original).includes("Synthetic college archive"));
  assert.ok(!JSON.stringify(original).includes("Synthetic full job description"));

  const archivePath = `/resumes/${selection.resumeId}/archive`;
  assert.equal((await request(archivePath, { method: "POST", cookie: owner.cookie })).status, 204);
  const afterArchive = await (await request(path, { cookie: owner.cookie })).json();
  assert.deepEqual(afterArchive.snapshot, original.snapshot);
  assert.equal(afterArchive.resumeArchived, true);
  assert.equal(afterArchive.canRunAgain, false);
  assert.equal((await request(`${path}/pdf`, { cookie: owner.cookie })).status, 200);
  assert.equal((await request(archivePath, { method: "DELETE", cookie: owner.cookie })).status, 204);
  const afterRestore = await (await request(path, { cookie: owner.cookie })).json();
  assert.equal(afterRestore.canRunAgain, true);

  const analysisPath = `/resumes/${selection.resumeId}/analysis`;
  const current = await (await request(analysisPath, { cookie: owner.cookie })).json();
  const edited = await request(analysisPath, {
    method: "PATCH", cookie: owner.cookie, body: {
      editVersion: current.editVersion,
      edits: { ...current.edits, skills: {
        hidden: [], entries: [{ id: randomUUID(), name: "Git", details: "Synthetic coursework" }],
      } },
    },
  });
  assert.equal(edited.status, 200);
  const stale = await save(owner, payload(selection, before));
  assert.equal(stale.status, 409);
  const conflict = await stale.json();
  assert.equal(conflict.code, "comparison_changed");
  assert.equal(conflict.comparison.score, 100);
  assert.equal(await db.savedAnalysis.count({ where: { userId: owner.id } }), 1);
  const updated = await save(owner, payload(selection, conflict.comparison));
  assert.equal(updated.status, 200);
  const updatedId = (await updated.json()).id;
  assert.notEqual(updatedId, id);

  await db.jobDescription.update({ where: { id: selection.jobId }, data: {
    title: "Changed title", requiredSkills: ["Python"],
  } });
  const afterJobEdit = await (await request(path, { cookie: owner.cookie })).json();
  assert.deepEqual(afterJobEdit.snapshot, original.snapshot);
  assert.equal(afterJobEdit.canRunAgain, true);
  const jobStale = await save(owner, payload(selection, conflict.comparison));
  assert.equal(jobStale.status, 409);
  assert.equal((await jobStale.json()).comparison.score, 0);
  await db.jobDescription.delete({ where: { id: selection.jobId } });
  const retained = await (await request(path, { cookie: owner.cookie })).json();
  assert.deepEqual(retained.snapshot, original.snapshot);
  assert.equal(retained.jobTitle, "Synthetic Developer");
  assert.equal(retained.score, 50);
  assert.equal(retained.canRunAgain, false);
  assert.deepEqual(await (await save(owner, input)).json(), { id });

  assert.equal((await request(`/resumes/${selection.resumeId}`, { method: "DELETE", cookie: owner.cookie })).status, 204);
  assert.equal((await request(path, { cookie: owner.cookie })).status, 404);
  assert.equal((await request(`/saved-analyses/${updatedId}`, { cookie: owner.cookie })).status, 404);
  assert.equal(await db.savedAnalysis.count({ where: { userId: owner.id } }), 0);
});

test("history pages are private, order tied dates by ID, and support deletion", async (t) => {
  const { db, request, candidate, setup, compare, payload, save } = await start(t);
  const owner = await candidate();
  const other = await candidate();
  const selection = await setup(owner);
  const comparison = await compare(owner, selection);
  assert.equal((await save(other, payload(selection, comparison))).status, 404);

  const ids = [];
  for (let index = 0; index < 3; index++) {
    const saved = await save(owner, payload(selection, comparison));
    assert.equal(saved.status, 200);
    ids.push((await saved.json()).id);
  }
  await db.savedAnalysis.updateMany({
    where: { id: { in: ids } }, data: { createdAt: new Date("2026-01-02T10:00:00Z") },
  });
  ids.sort().reverse();
  const firstResponse = await request("/saved-analyses?limit=2", { cookie: owner.cookie });
  assert.equal(firstResponse.status, 200);
  assert.equal(firstResponse.headers.get("cache-control"), "private, no-store");
  const first = await firstResponse.json();
  assert.deepEqual(first.reports.map(({ id }) => id), ids.slice(0, 2));
  assert.deepEqual(Object.keys(first.reports[0]).sort(), ["createdAt", "id", "jobSource", "jobTitle", "practice", "resumeName", "score"]);
  assert.ok(first.nextCursor);

  const path = `/saved-analyses/${ids[0]}`;
  assert.equal((await request(path, { cookie: other.cookie })).status, 404);
  assert.equal((await request(path, { method: "DELETE", cookie: other.cookie })).status, 404);
  assert.deepEqual(await (await request("/saved-analyses", { cookie: other.cookie })).json(), {
    reports: [], nextCursor: null,
  });
  assert.equal((await request("/saved-analyses?cursor=invalid", { cookie: owner.cookie })).status, 400);
  assert.equal((await request(path, { method: "DELETE", cookie: owner.cookie })).status, 204);
  assert.equal((await request(path, { cookie: owner.cookie })).status, 404);
  // Pagination uses the cursor's sort values even if the referenced row is deleted.
  assert.equal((await request(`/saved-analyses/${ids[1]}`, { method: "DELETE", cookie: owner.cookie })).status, 204);
  const next = await (await request(`/saved-analyses?limit=2&cursor=${first.nextCursor}`, { cookie: owner.cookie })).json();
  assert.deepEqual(next.reports.map(({ id }) => id), [ids[2]]);
  assert.equal(next.nextCursor, null);
});

async function pdfText(bytes) {
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      const { items } = await page.getTextContent();
      pages.push(items.map(({ str }) => str ?? "").join(" "));
    }
    return { text: pages.join("\n").replace(/\s+/g, " "), pages: pages.length };
  } finally {
    await task.destroy();
  }
}

test("private PDF export retains saved requirements, scoring version and long evidence after source changes", async (t) => {
  const { db, request, candidate, setup, compare, payload, save } = await start(t);
  const owner = await candidate();
  const other = await candidate();
  const selection = await setup(owner);
  const skills = Array.from({ length: 18 }, (_, index) => ({
    name: `Skill ${index + 1}`, details: null,
    sourceExcerpt: `Skill ${index + 1} ${"Synthetic technical evidence from an MCA project. ".repeat(4)}` +
      (index === 0 ? "Contact practice@example.test" : "Evidence retained."),
  }));
  await db.resumeAnalysis.update({ where: { resumeId: selection.resumeId }, data: {
    extraction: { ...emptyExtraction(), skills },
  } });
  await db.jobDescription.update({ where: { id: selection.jobId }, data: {
    title: "Développeur – अभ्यास", requiredSkills: [...skills.map(({ name }) => name), "Git"],
  } });
  const comparison = await compare(owner, selection);
  assert.equal(comparison.score, 95);
  const saved = await save(owner, payload(selection, comparison));
  assert.equal(saved.status, 200);
  const { id } = await saved.json();
  await db.resumeAnalysis.update({ where: { resumeId: selection.resumeId }, data: { extraction: emptyExtraction() } });
  await db.jobDescription.update({ where: { id: selection.jobId }, data: { title: "Rewritten role", requiredSkills: ["Python"] } });
  await db.jobDescription.delete({ where: { id: selection.jobId } });

  const path = `/saved-analyses/${id}/pdf`;
  assert.equal((await request(path)).status, 401);
  assert.equal((await request(path, { cookie: other.cookie })).status, 404);
  const reply = await request(path, { cookie: owner.cookie });
  assert.equal(reply.status, 200);
  assert.equal(reply.headers.get("cache-control"), "private, no-store");
  assert.equal(reply.headers.get("content-type"), "application/pdf");
  assert.equal(reply.headers.get("content-disposition"), `attachment; filename="resumepilot-analysis-${id}.pdf"`);
  const { text, pages } = await pdfText(await reply.arrayBuffer());
  assert.ok(pages > 1);
  assert.match(text, /Développeur/);
  assert.match(text, /अभ्यास/u);
  assert.match(text, /Scoring version: 1\.0\.0/);
  assert.match(text, /Match score: 95%/);
  assert.match(text, /Saved: \d{4}-\d{2}-\d{2}/);
  assert.match(text, /Saved excerpt: Skill 18 Synthetic technical evidence/);
  assert.match(text, /Prioritized gaps.*Requirement: Git/);
  assert.doesNotMatch(text, /practice@example\.test|Rewritten role|Python|Synthetic full job description/);
});

test("an unscorable comparison exports with its saved insufficient-requirements status", async (t) => {
  const { db, request, candidate, setup, compare, payload, save } = await start(t);
  const owner = await candidate();
  const selection = await setup(owner);
  await db.jobDescription.update({ where: { id: selection.jobId }, data: { requiredSkills: [] } });
  const comparison = await compare(owner, selection);
  assert.equal(comparison.score, null);
  const saved = await save(owner, payload(selection, comparison));
  assert.equal(saved.status, 200);
  const { id } = await saved.json();
  const reply = await request(`/saved-analyses/${id}/pdf`, { cookie: owner.cookie });
  assert.equal(reply.status, 200);
  const { text } = await pdfText(await reply.arrayBuffer());
  assert.match(text, /Insufficient job requirements/);
  assert.doesNotMatch(text, /Match score:/);
});

test("reviewed requirement evidence is score-neutral and a new comparison preserves the prior report", async (t) => {
  const { db, request, candidate, setup, compare, payload, save } = await start(t);
  const owner = await candidate();
  const selection = await setup(owner);
  const before = await compare(owner, selection);
  assert.equal(before.reviewedEvidence, undefined);
  const saved = await save(owner, payload(selection, before));
  assert.equal(saved.status, 200);
  const { id } = await saved.json();
  const path = `/saved-analyses/${id}`;
  const prior = await (await request(path, { cookie: owner.cookie })).json();

  await db.jobDescription.update({ where: { id: selection.jobId }, data: { requirements: {
    education: "Bachelor degree or equivalent experience", keywords: "JavaScript, JS, SQL", experience: "", responsibilities: "", industry: "",
  } } });
  const after = await compare(owner, selection);
  assert.equal(after.score, before.score);
  assert.equal(after.scoringVersion, before.scoringVersion);
  assert.deepEqual(after.reviewedEvidence.keywords.map(({ status }) => status), ["evidenced", "unevidenced"]);
  assert.equal(after.reviewedEvidence.education[0].status, "ambiguous");
  const copy = await db.resume.create({ data: {
    userId: owner.id, fileName: "Second synthetic resume.pdf", fileSize: 100, extractedText: "Skills: JS",
    analysis: { create: { extraction: { ...emptyExtraction(), skills: [{ name: "JS", details: null, sourceExcerpt: "Skills: JS" }] } } },
  } });
  const ranked = await request("/rank-resumes", { method: "POST", cookie: owner.cookie, body: {
    jobSource: selection.jobSource, jobId: selection.jobId, resumeIds: [selection.resumeId, copy.id],
  } });
  assert.equal(ranked.status, 200);
  const rankedMatch = (await ranked.json()).find(({ result }) => result.resume.id === selection.resumeId);
  assert.equal(rankedMatch.result.score, after.score);
  assert.deepEqual(rankedMatch.result.reviewedEvidence, after.reviewedEvidence);
  const reopened = await (await request(path, { cookie: owner.cookie })).json();
  assert.deepEqual(reopened.snapshot, prior.snapshot);
  const pdf = await request(`${path}/pdf`, { cookie: owner.cookie });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  const { text } = await pdfText(await pdf.arrayBuffer());
  assert.match(text, /Match score: 50%/u);
  assert.doesNotMatch(text, /equivalent experience/u);
});
