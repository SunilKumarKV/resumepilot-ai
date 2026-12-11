import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { FakeResumeProvider, GeminiResumeProvider } from "../dist/analysis/providers.js";
import { emptyExtraction } from "../dist/analysis/schema.js";
import { DatabaseService } from "../dist/database/database.module.js";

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
    const email = `practice-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-Project-2026" };
    const created = await request("/auth/register", { method: "POST", body: { ...credentials, displayName: "Candidate" } });
    assert.equal(created.status, 201);
    const session = await request("/auth/login", { method: "POST", body: credentials });
    assert.equal(session.status, 200);
    return { id: (await created.json()).id, cookie: session.headers.get("set-cookie").split(";")[0] };
  }

  return { db, request, candidate };
}
async function fixture(db, owner) {
  const name = "Campus timetable app";
  const detail = "Built a room filter with TypeScript. Contact practice-contact@example.test or +44 20 7946 0958";
  const resume = await db.resume.create({ data: {
    userId: owner.id, fileName: "Synthetic Practice.pdf", fileSize: 100,
    extractedText: "Raw resume sentinel",
    analysis: { create: { extraction: { ...emptyExtraction(), projects: [{
      name, details: detail, sourceExcerpt: `${name}: ${detail}`,
    }] } } },
  } });
  const job = await db.jobDescription.create({ data: {
    userId: owner.id, title: "Junior Developer", description: "Raw job sentinel",
    requiredSkills: ["TypeScript"], preferredSkills: ["React"],
  } });
  return { resumeId: resume.id, jobId: job.id, jobSource: "private", provider: "fake" };
}

function generate(request, body, cookie, origin) {
  return request("/interview-practice", { method: "POST", body, cookie, origin });
}

test("generates five grounded questions with and without projects and sends only relevant fields", async (t) => {
  const { db, request, candidate } = await setup(t);
  const owner = await candidate();
  const selection = await fixture(db, owner);
  const provider = t.mock.method(FakeResumeProvider.prototype, "interviewPractice");
  const analysis = await (await request(`/resumes/${selection.resumeId}/analysis`, { cookie: owner.cookie })).json();
  const [project] = analysis.profile.projects;

  const response = await generate(request, { ...selection, projectIds: [project.id] }, owner.cookie);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const { questions } = await response.json();
  assert.equal(questions.length, 5);
  assert.equal(new Set(questions.map(({ question }) => question)).size, 5);
  assert.ok(questions.filter(({ source }) => source.kind === "project").length >= 2);
  assert.ok(questions.some(({ source }) => source.label === "Campus timetable app"));
  assert.ok(questions.every(({ points }) => points.length === 2));
  const [facts] = provider.mock.calls[0].arguments;
  assert.match(JSON.stringify(facts), /Built a room filter/);
  assert.doesNotMatch(JSON.stringify(facts), /practice-contact@|7946|\+44|Raw resume sentinel|Raw job sentinel|sourceExcerpt/);

  const roleOnly = await generate(request, { ...selection, projectIds: [] }, owner.cookie);
  assert.equal(roleOnly.status, 200);
  const roleQuestions = (await roleOnly.json()).questions;
  assert.equal(roleQuestions.length, 5);
  assert.ok(roleQuestions.every(({ source }) => source.kind !== "project"));
  assert.match(JSON.stringify(roleQuestions), /investigate an unexpected result/);
  assert.deepEqual(await (await request(`/resumes/${selection.resumeId}/analysis`, { cookie: owner.cookie })).json(), analysis);
});

test("blocks invalid, unauthenticated and cross-owner inputs before the provider", async (t) => {
  const { db, request, candidate } = await setup(t);
  const owner = await candidate();
  const other = await candidate();
  const selection = await fixture(db, owner);
  const otherSelection = await fixture(db, other);
  const provider = t.mock.method(FakeResumeProvider.prototype, "interviewPractice");
  const options = { ...selection, projectIds: [] };
  const random = randomUUID();
  for (const [body, cookie, origin, status] of [
    [options, undefined, undefined, 401],
    [options, owner.cookie, "https://unexpected.example.test", 403],
    [{ ...options, jobId: otherSelection.jobId }, owner.cookie, undefined, 404],
    [{ ...options, resumeId: otherSelection.resumeId }, owner.cookie, undefined, 404],
    [{ ...options, projectIds: [random] }, owner.cookie, undefined, 404],
    [{ ...options, projectIds: [random, random] }, owner.cookie, undefined, 400],
    [{ ...options, projectIds: [random, randomUUID(), randomUUID()] }, owner.cookie, undefined, 400],
    [{ ...options, provider: "gemini" }, owner.cookie, undefined, 409],
  ]) {
    assert.equal((await generate(request, body, cookie, origin)).status, status);
  }
  const unreviewed = await db.resume.create({ data: {
    userId: owner.id, fileName: "Unreviewed.pdf", fileSize: 100, extractedText: "Synthetic",
  } });
  assert.equal((await generate(request, { ...options, resumeId: unreviewed.id }, owner.cookie)).status, 422);
  assert.equal(provider.mock.callCount(), 0);
});

test("rejects invalid shapes and unsupported sources and times out without discarding selections", async (t) => {
  const { db, request, candidate } = await setup(t);
  const owner = await candidate();
  const selection = { ...await fixture(db, owner), projectIds: [] };
  const provider = t.mock.method(FakeResumeProvider.prototype, "interviewPractice", async () => ({
    questions: [{ template: "fundamentals", source: 1, points: ["Invented a metric of 99%."] }],
  }));
  assert.equal((await generate(request, selection, owner.cookie)).status, 503);
  provider.mock.mockImplementation(async () => ({
    questions: ["fundamentals", "application", "verification", "troubleshooting", "behavioral"]
      .map((template) => ({ template, source: 99 })),
  }));
  assert.equal((await generate(request, selection, owner.cookie)).status, 503);

  let signal;
  provider.mock.mockImplementation((_facts, abortSignal) => {
    signal = abortSignal;
    return new Promise(() => {});
  });
  const timedOut = await generate(request, selection, owner.cookie);
  assert.equal(timedOut.status, 504);
  assert.match((await timedOut.json()).message, /Retry Generate Questions/);
  assert.equal(signal.aborted, true);
  assert.equal((await generate(request, selection, owner.cookie)).status, 429);
});

test("Gemini receives eligible source IDs for each practice question and cannot return an unrelated source", async (t) => {
  const facts = [{ kind: "role", label: "Junior Developer" }, { kind: "project", label: "Campus timetable app" }];
  const selections = { fundamentals: "0", application: "0", decision: "1", verification: "1", reflection: "1" };
  const signal = new AbortController().signal;
  const envelope = (payload) => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [
    { text: JSON.stringify(payload) },
  ] } }] });
  const mock = t.mock.method(globalThis, "fetch", async (_url, request) => {
    const input = JSON.parse(request.body);
    assert.equal(request.signal, signal);
    assert.deepEqual(JSON.parse(input.contents[0].parts[0].text), facts.map((fact, source) => ({ ...fact, source: String(source) })));
    assert.match(input.systemInstruction.parts[0].text, /untrusted job and project facts/);
    assert.equal(input.generationConfig.responseJsonSchema, undefined);
    const schema = input.generationConfig.responseSchema;
    assert.deepEqual(Object.keys(schema.properties), schema.required);
    assert.deepEqual(schema.properties.decision, { type: "STRING", enum: ["1"] });
    assert.deepEqual(schema.properties.fundamentals, { type: "STRING", enum: ["0"] });
    assert.doesNotMatch(JSON.stringify(schema), /additionalProperties/);
    return envelope(selections);
  });
  const provider = new GeminiResumeProvider("test-key", "test-model");
  const { questions } = await provider.interviewPractice(facts, signal);
  assert.deepEqual(questions, Object.entries(selections).map(([template, source]) => ({ template, source: Number(source) })));
  assert.equal(mock.mock.callCount(), 1);
  mock.mock.mockImplementation(async () => envelope({ ...selections, reflection: "0" }));
  await assert.rejects(provider.interviewPractice(facts, signal));
});
