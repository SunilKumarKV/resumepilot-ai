import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { FakeResumeProvider, GeminiResumeProvider } from "../dist/analysis/providers.js";
import { emptyExtraction } from "../dist/analysis/schema.js";
import { DatabaseService } from "../dist/database/database.module.js";

const facts = {
  provider: "fake", confirmed: true, mode: "individual",
  title: "Campus timetable app", problem: "Students missed room changes", tools: "TypeScript and SQLite",
  contribution: "Built the room change filter and tested its empty state",
  result: "Students could find updated rooms from one list",
};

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
    return { id: (await created.json()).id, cookie: session.headers.get("set-cookie").split(";")[0] };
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
  const path = `/resumes/${resume.id}/analysis`;
  const load = () => request(path, { cookie: owner.cookie }).then((response) => response.json());
  const draft = (body, cookie = owner.cookie, origin) => request(`${path}/project-coach`, { method: "POST", body, cookie, origin });
  return { db, owner, resume, extraction, path, load, draft, request, candidate };
}

test("individual and team drafts use verified facts, while saving leaves extraction and prior reports intact", async (t) => {
  const { db, owner, resume, extraction, path, load, draft, request } = await setup(t);
  const initial = await load();
  const responses = await draft({ ...facts, projectId: initial.profile.projects[0].id });
  assert.equal(responses.status, 200);
  const { bullets } = await responses.json();
  assert.equal(bullets.length, 2);
  assert.match(bullets[0].text, /Built the room change filter/);
  assert.deepEqual(bullets[0].facts.map(({ key }) => key), ["contribution", "tools"]);
  assert.doesNotMatch(JSON.stringify(bullets), /Measured project result/);
  assert.deepEqual(await load(), initial);

  const team = await draft({ ...facts, mode: "team", teamWork: "Teammates built the 6 reports", measurement: "Tested 3 room-change cases" });
  assert.equal(team.status, 200);
  const teamBullets = (await team.json()).bullets;
  assert.equal(teamBullets.length, 3);
  assert.match(teamBullets[2].text, /Tested 3 room-change cases/);
  assert.doesNotMatch(JSON.stringify(teamBullets), /6 reports/);

  const job = await db.jobDescription.create({ data: {
    userId: owner.id, title: "Synthetic developer", description: "Synthetic role", requiredSkills: ["TypeScript"],
  } });
  const selection = { resumeId: resume.id, jobId: job.id, jobSource: "private" };
  const comparison = await (await request("/compare", { method: "POST", body: selection, cookie: owner.cookie })).json();
  const saved = await request("/saved-analyses", { method: "POST", cookie: owner.cookie, body: {
    ...selection, comparisonToken: comparison.comparisonToken, requestId: randomUUID(),
  } });
  assert.equal(saved.status, 200);
  const reportPath = `/saved-analyses/${(await saved.json()).id}`;
  const before = await (await request(reportPath, { cookie: owner.cookie })).json();

  const approved = "Built and tested the room-change filter with TypeScript.";
  const update = await request(path, { method: "PATCH", cookie: owner.cookie, body: {
    editVersion: initial.editVersion,
    edits: { ...initial.edits, projects: {
      hidden: [initial.profile.projects[0].id],
      entries: [{ id: randomUUID(), name: facts.title, details: null, approvedBullets: [approved] }],
    } },
  } });
  assert.equal(update.status, 200);
  assert.deepEqual((await load()).profile.projects[0].approvedBullets, [approved]);
  assert.deepEqual((await db.resumeAnalysis.findUnique({ where: { resumeId: resume.id } })).extraction, extraction);
  assert.deepEqual((await (await request(reportPath, { cookie: owner.cookie })).json()).snapshot, before.snapshot);
});

test("ownership and vague contributions are checked before the provider; invalid claims and timeouts are rejected", async (t) => {
  const { draft, load, candidate } = await setup(t);
  const other = await candidate();
  const initial = await load();
  const provider = t.mock.method(FakeResumeProvider.prototype, "draftProject", async () => ({ bullets: [] }));

  assert.equal((await draft(facts, null)).status, 401);
  assert.equal((await draft(facts, other.cookie)).status, 404);
  assert.equal((await draft(facts, undefined, "https://unexpected.example.test")).status, 403);
  assert.equal((await draft({ ...facts, projectId: randomUUID() })).status, 404);
  assert.equal((await draft({ ...facts, confirmed: false })).status, 400);
  assert.equal((await draft({ ...facts, mode: "team" })).status, 400);
  const vague = await draft({ ...facts, contribution: "I worked on the project" });
  assert.equal(vague.status, 422);
  assert.match((await vague.json()).message, /Which feature did you build or test/);
  assert.equal(provider.mock.callCount(), 0);

  assert.equal((await draft(facts)).status, 503);
  provider.mock.mockImplementation(async () => ({
    bullets: [
      { template: "contribution", facts: ["contribution", "tools"] },
      { template: "measurement", facts: ["measurement"] },
    ],
  }));
  const unsupported = await draft(facts);
  assert.equal(unsupported.status, 503);
  assert.match((await unsupported.json()).message, /could not be verified/);

  let signal;
  provider.mock.mockImplementation(async (_input, received) => {
    signal = received;
    return new Promise(() => {});
  });
  const timeout = await draft(facts);
  assert.equal(timeout.status, 504);
  assert.match((await timeout.json()).message, /Retry Generate Bullets/);
  assert.equal(signal.aborted, true);
  assert.equal((await draft(facts)).status, 429);
  assert.deepEqual(await load(), initial);
});

test("Gemini Project Coach uses the shared transport and sends only the drafting facts", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (_url, request) => {
    const input = JSON.parse(request.body);
    assert.match(input.systemInstruction.parts[0].text, /untrusted candidate facts/);
    const schema = input.generationConfig.responseSchema;
    assert.equal(schema.properties.bullets.items.properties.template.type, "STRING");
    assert.equal(input.generationConfig.responseJsonSchema, undefined);
    assert.doesNotMatch(JSON.stringify(schema), /additionalProperties/);
    assert.deepEqual(JSON.parse(input.contents[0].parts[0].text), {
      title: facts.title, problem: facts.problem, tools: facts.tools,
      contribution: facts.contribution, result: facts.result,
    });
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [
      { text: '{"bullets":[{"template":"contribution","facts":["contribution","tools"]}]}' },
    ] } }] });
  });
  const provider = new GeminiResumeProvider("test-key", "test-model");
  await provider.draftProject({
    title: facts.title, problem: facts.problem, tools: facts.tools,
    contribution: facts.contribution, result: facts.result,
  }, new AbortController().signal);
  assert.equal(mock.mock.callCount(), 1);
});
