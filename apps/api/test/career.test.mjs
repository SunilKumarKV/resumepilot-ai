import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { FakeResumeProvider } from "../dist/analysis/providers.js";
import { DatabaseService } from "../dist/database/database.module.js";

async function setup(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  async function send(path, method = "GET", body, cookie, origin = process.env.WEB_ORIGIN ?? "http://localhost:3000") {
    const headers = new Headers({ Origin: origin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  }
  async function candidate() {
    const email = `career-${randomUUID()}@example.test`;
    emails.push(email);
    const input = { email, password: "Synthetic-Career-2026" };
    assert.equal((await send("/auth/register", "POST", { ...input, displayName: "Synthetic Candidate" })).status, 201);
    const response = await send("/auth/login", "POST", input);
    assert.equal(response.status, 200);
    return { id: (await response.json()).id, cookie: response.headers.get("set-cookie").split(";")[0] };
  }
  return { db, send, candidate };
}

test("career goals, selected evidence, and milestone progress remain private and survive plan regeneration", async (t) => {
  const { db, send, candidate } = await setup(t);
  const owner = await candidate();
  const stranger = await candidate();
  const ownerSend = (path, method, body) => send(path, method, body, owner.cookie);
  const job = await db.jobDescription.create({ data: {
    userId: owner.id, title: "Customer Support", description: "Full job sentinel",
  } });
  const body = { role: "Customer Support", weeklyMinutes: 60, targetDate: "2030-04-02",
    job: { jobId: job.id, jobSource: "private" } };
  assert.equal((await send("/career", "POST", body, stranger.cookie)).status, 404);
  assert.equal((await send("/career", "POST", body, owner.cookie, "https://elsewhere.example")).status, 403);
  const created = await ownerSend("/career", "POST", body);
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("cache-control"), "private, no-store");
  const goal = await created.json();
  const path = `/career/${goal.id}`;
  assert.equal(goal.job.title, "Customer Support");
  assert.deepEqual((await (await send("/career", "GET", undefined, stranger.cookie)).json()).goals, []);
  assert.equal((await send(path, "PATCH", { action: "archive", archived: true, version: 0 }, stranger.cookie)).status, 404);
  const resume = await db.resume.create({ data: { userId: owner.id,
    fileName: "Synthetic.pdf", fileSize: 10, extractedText: "Raw resume sentinel" } });
  const comparison = await db.savedAnalysis.create({ data: { userId: owner.id, resumeId: resume.id, requestId: randomUUID(),
    comparisonToken: "a".repeat(64), jobId: job.id, jobSource: "private", jobTitle: job.title, resumeName: resume.fileName,
    snapshot: { result: { gaps: [{ category: "required", items: [{ requirement: "Communication", reason: "Raw evidence sentinel" }] }] } },
  } });
  const interview = await db.mockInterview.create({ data: { userId: owner.id, resumeId: resume.id, role: "Support", mode: "mixed",
    questions: [], answers: [{ answer: "Written answer sentinel" }],
    feedback: { answers: [{ topic: "Teamwork", kind: "behavioral", excerpt: "Excerpt sentinel", dimensions: { relevance: 1, clarity: 1, evidence: 0, accuracy: null } }] },
  } });
  const request = { question: "How do I transition? example@example.test", comparisonId: comparison.id };
  const previewResponse = await ownerSend(`${path}/preview`, "POST", request);
  assert.equal(previewResponse.status, 201);
  const preview = await previewResponse.json();
  assert.match(JSON.stringify(preview.context), /Communication/);
  assert.doesNotMatch(JSON.stringify(preview.context), /example@example|Raw evidence|Teamwork|Written answer/);
  const otherGoal = await (await send("/career", "POST", { ...body, job: null }, stranger.cookie)).json();
  assert.equal((await send(`/career/${otherGoal.id}/preview`, "POST", request, stranger.cookie)).status, 404);
  assert.equal((await send(`/career/${otherGoal.id}/preview`, "POST", { question: "How can I grow?", interviewId: interview.id }, stranger.cookie)).status, 404);
  const withInterview = await (await ownerSend(`${path}/preview`, "POST", { ...request, interviewId: interview.id })).json();
  assert.match(JSON.stringify(withInterview.context), /Teamwork/);
  assert.doesNotMatch(JSON.stringify(withInterview.context), /Excerpt sentinel|Written answer sentinel/);

  const mocked = t.mock.method(FakeResumeProvider.prototype, "careerRoadmap", async () => ({
    items: [{ source: 0, action: "study", resourceIds: ["pl-300"] }],
  }));
  const generation = { ...request, preview: preview.preview, provider: "fake" };
  assert.equal((await ownerSend(`${path}/generate`, "POST", { ...generation, interviewId: interview.id })).status, 409);
  assert.equal(mocked.mock.callCount(), 0);
  assert.equal((await ownerSend(`${path}/generate`, "POST", generation)).status, 503);
  assert.deepEqual((await db.careerGoal.findUniqueOrThrow({ where: { id: goal.id } })).milestones, []);
  mocked.mock.mockImplementation(async () => ({ items: [{ source: 0, action: "practice", resourceIds: ["openlearn-communication"] }] }));
  const draftResponse = await ownerSend(`${path}/generate`, "POST", generation);
  assert.equal(draftResponse.status, 201);
  const draft = await draftResponse.json();
  assert.equal(draft.milestones[0].title, "Review Communication");
  assert.ok(draft.milestones[0].minutes <= 60);
  const saved = await (await ownerSend(`${path}/plan`, "POST", draft)).json();
  const [step] = saved.milestones;
  const marked = await (await ownerSend(path, "PATCH", { action: "milestone", milestoneId: step.id, status: "complete", version: saved.version })).json();
  const refreshed = await (await ownerSend(`${path}/preview`, "POST", request)).json();
  mocked.mock.mockImplementation(async () => ({ items: [{ source: 1, action: "transition", resourceIds: [] }] }));
  const regenerated = await (await ownerSend(`${path}/generate`, "POST", { ...generation, preview: refreshed.preview })).json();
  const after = await (await ownerSend(`${path}/plan`, "POST", regenerated)).json();
  assert.deepEqual(after.milestones[0], marked.milestones[0]);
  assert.equal(after.milestones.length, 2);
  assert.equal((await ownerSend(`${path}/plan`, "POST", draft)).status, 409);
  const list = await (await ownerSend("/career")).json();
  assert.equal(list.salary.status, "unavailable");
  assert.ok(!("amount" in list.salary));
  assert.equal(list.goals[0].milestones[0].status, "complete");
  const archived = await (await ownerSend(path, "PATCH", { action: "archive", archived: true, version: after.version })).json();
  assert.ok(archived.archivedAt);
  assert.equal((await ownerSend(`${path}/preview`, "POST", request)).status, 409);
});

test("learning priorities count distinct saved non-practice jobs and expose only owned links", async (t) => {
  const { emptyExtraction } = await import("../dist/analysis/schema.js");
  const { db, send, candidate } = await setup(t);
  const owner = await candidate();
  const stranger = await candidate();
  const resume = await db.resume.create({ data: {
    userId: owner.id, fileName: "Synthetic.pdf", fileSize: 10, extractedText: "Local fixture",
    analysis: { create: { extraction: emptyExtraction() } },
  } });
  await db.jobDescription.createMany({ data: [
    { userId: owner.id, title: "Backend", description: "Fixture", requiredSkills: ["JS"], preferredSkills: ["JavaScript"] },
    { userId: owner.id, title: "Frontend", description: "Fixture", requiredSkills: ["JavaScript", "CSS"] },
    { userId: owner.id, title: "Practice", description: "Fixture", requiredSkills: ["CSS"], practice: true },
    { userId: stranger.id, title: "Private other", description: "Fixture", requiredSkills: ["CSS"] },
  ] });
  FakeResumeProvider.prototype.learningPlans = async (skills) => {
    assert.match(skills[0], /^(JS|JavaScript)$/);
    assert.equal(skills[1], "CSS");
    return skills.map(() => ["Read the basics.", "Build an example.", "Check the result."]);
  };
  t.after(() => { delete FakeResumeProvider.prototype.learningPlans; });
  const body = { resumeId: resume.id, consent: true };
  assert.equal((await send("/career/learning-gaps", "POST", body, stranger.cookie)).status, 404);
  const result = await send("/career/learning-gaps", "POST", body, owner.cookie);
  assert.equal(result.status, 201);
  const data = await result.json();
  assert.equal(data.listingCount, 2);
  assert.deepEqual(data.suggestions.map(({ listings }) => listings.length), [2, 1]);
  assert.equal(data.suggestions[0].resource, "https://developer.mozilla.org/en-US/docs/Web/JavaScript");
});
