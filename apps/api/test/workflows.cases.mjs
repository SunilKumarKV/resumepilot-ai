import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { Allowance } from "../dist/billing/allowance.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { FakeResumeProvider } from "../dist/analysis/providers.js";
import { Workflows } from "../dist/workflows/workflows.js";

const origin = "http://localhost:3000";
async function setup(t) {
  const config = { NODE_ENV: "test", WEB_ORIGIN: origin, AI_PROVIDER: "fake", AI_TIMEOUT_MS: "500",
    RATE_LIMIT_BACKEND: "memory", MAIL_DRIVER: "disabled", AI_FREE_MONTHLY: "30", BILLING_MODE: "disabled" };
  const prior = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  Object.assign(process.env, config);
  let app;
  try { app = await NestFactory.create(AppModule, { logger: false, abortOnError: false }); }
  finally {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
  const db = app.get(DatabaseService);
  const workflows = app.get(Workflows);
  const allowance = app.get(Allowance);
  const users = [];
  const cells = [];
  t.after(async () => {
    try {
      await db.placementCell.deleteMany({ where: { id: { in: cells } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
    } finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const request = (path, { method = "GET", cookie, body } = {}) => fetch(url + path, {
    method, headers: { Origin: origin, ...(cookie && { Cookie: cookie }), ...(body && { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(8000),
  });
  async function account() {
    const credentials = { email: `prepare-${randomUUID()}@example.test`, password: "Synthetic-Preparation-38" };
    assert.equal((await request("/auth/register", { method: "POST", body: { ...credentials, displayName: "Synthetic candidate" } })).status, 201);
    const result = await request("/auth/login", { method: "POST", body: credentials });
    assert.equal(result.status, 200);
    const { id } = await result.json();
    users.push(id);
    return { id, cookie: result.headers.get("set-cookie").split(";")[0] };
  }
  async function fixtures(owner, campus = false) {
    const entry = (name, details) => ({ id: randomUUID(), name, details });
    const resume = await db.resume.create({ data: {
      userId: owner.id, fileName: "Synthetic Preparation.pdf", extractedText: "PRIVATE-SENTINEL-38",
      fileSize: 100, analysis: { create: { edits: {
        education: { hidden: [], entries: [] }, internships: { hidden: [], entries: [] },
        workExperience: { hidden: [], entries: [] }, certifications: { hidden: [], entries: [] },
        skills: { hidden: [], entries: [entry("Python", null)] },
        projects: { hidden: [], entries: [entry("Campus timetable", "Implemented a Python scheduling tool")] },
      } } },
    } });
    const listing = { title: "Synthetic Analyst", description: "Synthetic preparation role", requiredSkills: ["Python", "SQL"] };
    if (!campus) return { resumeId: resume.id, jobId: (await db.jobDescription.create({ data: { userId: owner.id, ...listing } })).id, jobSource: "private" };
    const cell = await db.placementCell.create({ data: { slug: `preparation-${randomUUID()}`, name: "Synthetic placement" } });
    cells.push(cell.id);
    await db.placementMembership.create({ data: { cellId: cell.id, userId: owner.id, role: "student" } });
    const job = await db.campusJob.create({ data: { ...listing, cellId: cell.id, status: "published" } });
    return { resumeId: resume.id, jobId: job.id, jobSource: "campus", cellId: cell.id };
  }
  return { db, workflows, allowance, request, account, fixtures };
}

test("synthetic workflow evaluates approval, grounding, schema validity, quota and saved version provenance", async (t) => {
  const { db, workflows, allowance, request, account, fixtures } = await setup(t);
  const owner = await account();
  const other = await account();
  const selection = await fixtures(owner);
  const input = { ...selection, requestId: randomUUID() };
  const openings = await Promise.all(Array.from({ length: 2 }, () => request("/workflows", { ...owner, method: "POST", body: input })));
  assert.ok(openings.every(({ status }) => status === 201));
  const [{ id }, duplicate] = await Promise.all(openings.map((response) => response.json()));
  assert.equal(duplicate.id, id);
  assert.equal((await request(`/workflows/${id}`, other)).status, 404);
  assert.equal((await request("/workflows", { ...other, method: "POST", body: input })).status, 404);
  const calls = [];
  for (const method of ["tailor", "interviewPractice", "careerRoadmap"]) {
    const original = FakeResumeProvider.prototype[method];
    t.mock.method(FakeResumeProvider.prototype, method, function (...args) {
      calls.push({ method, input: args[0] });
      return original.apply(this, args);
    });
  }
  assert.equal(await workflows.processOne(), false);
  assert.equal(calls.length, 0);
  const view = () => workflows.view(owner.id, id);
  let plan = await view();
  assert.equal(plan.comparison.score, 50);
  assert.equal(plan.allowance.remaining, 30);
  const approve = (kind, body) => request(`/workflows/${id}/steps/${kind}/approve`, { ...owner, method: "POST", body });
  assert.equal((await approve("tailoring", { revision: plan.revision, provider: "fake", consent: false })).status, 400);

  const approval = { revision: plan.revision, provider: "fake", consent: true };
  const responses = await Promise.all([approve("tailoring", approval), approve("tailoring", approval)]);
  assert.ok(responses.every(({ status }) => status === 202));
  const [receipt, replay] = await Promise.all(responses.map((response) => response.json()));
  assert.equal(receipt.id, replay.id);
  assert.equal((await allowance.status(owner.id)).remaining, 29);
  assert.equal(await workflows.processOne(), true);
  plan = await view();
  const draft = plan.steps.find(({ id }) => id === receipt.id);
  assert.equal(draft.state, "completed");
  assert.equal(draft.result.suggestions[0].kind, "summary");
  assert.ok(draft.result.suggestions.every((item) => plan.plan.tailoring.some((fact) => fact.id === item.factId && fact.text === item.original)));
  assert.equal(await db.resume.count({ where: { userId: owner.id } }), 1);

  await assert.rejects(workflows.apply(owner.id, id, receipt.id, { consent: false, accept: [0], revision: plan.revision }),
    (error) => error.getStatus() === 400);
  const selectionToApply = { consent: true, accept: [0], revision: plan.revision };
  const [applied, appliedReplay] = await Promise.all([
    workflows.apply(owner.id, id, receipt.id, selectionToApply),
    workflows.apply(owner.id, id, receipt.id, selectionToApply),
  ]);
  assert.equal(applied.id, appliedReplay.id);
  await assert.rejects(workflows.apply(owner.id, id, receipt.id, { ...selectionToApply, accept: [1] }),
    (error) => error.getStatus() === 409);
  const snapshot = await db.resume.findUniqueOrThrow({ where: { id: applied.id } });
  assert.equal(snapshot.editorSnapshot.summary, draft.result.suggestions[0].text);
  assert.equal(snapshot.sourceResumeId, selection.resumeId);
  assert.equal((await db.resume.findUniqueOrThrow({ where: { id: selection.resumeId } })).extractedText, "PRIVATE-SENTINEL-38");

  plan = await view();
  assert.equal(plan.resumeId, applied.id);
  assert.equal(plan.comparison.score, 50);
  for (const kind of ["interview", "career"]) {
    assert.equal((await approve(kind, { ...approval, revision: plan.revision })).status, 202);
    assert.equal(await workflows.processOne(), true);
  }
  plan = await view();
  const practice = plan.steps.find(({ kind }) => kind === "interview").result.questions;
  assert.equal(practice.length, 5);
  assert.ok(practice.every(({ question, points, source }) => question && points.length && ["Synthetic Analyst", "Python", "SQL", "Campus timetable"].includes(source.label)));
  const milestones = plan.steps.find(({ kind }) => kind === "career").result.milestones;
  assert.ok(milestones.length >= 1 && milestones.every(({ evidence, minutes }) => evidence.source === selection.jobId && minutes > 0));
  assert.deepEqual(calls.map(({ method }) => method), ["tailor", "interviewPractice", "careerRoadmap"]);
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE-SENTINEL-38/);
  assert.equal(plan.allowance.remaining, 27);
  t.diagnostic("Grounded outputs and explicit approvals verified: tailoring, interview, career. Provider calls before approval: 0.");

  await db.resume.delete({ where: { id: applied.id } });
  assert.equal(await db.applicationWorkflow.count({ where: { id } }), 0);
  assert.equal(await db.applicationWorkflowStep.count({ where: { workflowId: id } }), 0);
});

test("revoked campus access and stale approvals block provider calls; timeout retries and reclaimed leases reuse usage", async (t) => {
  const { db, workflows, allowance, account, fixtures } = await setup(t);
  const owner = await account();
  const { cellId, ...selection } = await fixtures(owner, true);
  const { id } = await workflows.open(owner.id, { ...selection, requestId: randomUUID() });
  const body = (revision) => ({ revision, provider: "fake", consent: true });
  let view = await workflows.view(owner.id, id);
  await db.campusJob.update({ where: { id: selection.jobId }, data: { requiredSkills: ["Python"] } });
  await assert.rejects(workflows.approve(owner.id, id, "tailoring", body(view.revision)), (error) => error.getStatus() === 409);
  view = await workflows.view(owner.id, id);
  await workflows.refresh(owner.id, id, { revision: view.latestRevision });
  const { id: stepId } = await workflows.approve(owner.id, id, "tailoring", body(view.latestRevision));
  const original = FakeResumeProvider.prototype.tailor;
  const provider = t.mock.method(FakeResumeProvider.prototype, "tailor", () => new Promise(() => {}));
  assert.equal(await workflows.processOne(), true);
  assert.equal((await db.applicationWorkflowStep.findUniqueOrThrow({ where: { id: stepId } })).error, "provider_timeout");
  assert.equal(provider.mock.callCount(), 1);
  assert.equal((await allowance.status(owner.id)).remaining, 29);
  const retry = await workflows.approve(owner.id, id, "tailoring", body(view.latestRevision));
  assert.equal(retry.id, stepId);

  // Simulate an abandoned claim from an instance that stopped before writing.
  await db.applicationWorkflowStep.update({ where: { id: stepId }, data: {
    state: "running", leaseToken: randomUUID(), leaseUntil: new Date(0),
  } });
  provider.mock.mockImplementation(original);
  assert.equal(await workflows.processOne(), true);
  assert.equal((await db.applicationWorkflowStep.findUniqueOrThrow({ where: { id: stepId } })).state, "completed");
  assert.equal((await allowance.status(owner.id)).remaining, 29);
  const next = await workflows.approve(owner.id, id, "interview", body(view.latestRevision));
  const interview = t.mock.method(FakeResumeProvider.prototype, "interviewPractice", () => {
    assert.fail("Revoked job visibility reached the provider.");
  });
  await db.placementMembership.delete({ where: { cellId_userId: { cellId, userId: owner.id } } });
  assert.equal(await workflows.processOne(), true);
  assert.equal(interview.mock.callCount(), 0);
  assert.equal((await db.applicationWorkflowStep.findUniqueOrThrow({ where: { id: next.id } })).error, "source_changed");
  await assert.rejects(workflows.view(owner.id, id), (error) => error.getStatus() === 404);
});

test("cancellation skips pending steps and fences an in-flight result", async (t) => {
  const { db, workflows, account, fixtures } = await setup(t);
  const owner = await account();
  const selection = await fixtures(owner);
  const { id } = await workflows.open(owner.id, { ...selection, requestId: randomUUID() });
  const plan = await workflows.view(owner.id, id);
  const body = { revision: plan.revision, provider: "fake", consent: true };
  const ready = Promise.withResolvers();
  const finished = Promise.withResolvers();
  t.mock.method(FakeResumeProvider.prototype, "tailor", (input) => {
    ready.resolve();
    return finished.promise.then(() => ({ summary: input.facts[0].id, bullets: [] }));
  });
  const step = await workflows.approve(owner.id, id, "tailoring", body);
  const work = workflows.processOne();
  await Promise.race([ready.promise, work.then(() => assert.fail("Step did not reach fake provider."))]);
  const pending = await workflows.approve(owner.id, id, "career", body);
  await workflows.cancel(owner.id, id);
  finished.resolve();
  await work;
  const rows = await db.applicationWorkflowStep.findMany({ where: { id: { in: [step.id, pending.id] } } });
  assert.ok(rows.every(({ state, result }) => state === "skipped" && result === null));
  assert.equal(rows.find(({ id }) => id === pending.id).attempts, 0);
  assert.equal(await workflows.processOne(), false);
  await assert.rejects(workflows.approve(owner.id, id, "interview", body), (error) => error.getStatus() === 409);
});

test("synthetic workflow rejects unsupported provider recipes in tailoring, practice and career guidance", async (t) => {
  const { db, workflows, allowance, account, fixtures } = await setup(t);
  const owner = await account();
  const selection = await fixtures(owner);
  const { id } = await workflows.open(owner.id, { ...selection, requestId: randomUUID() });
  const { revision } = await workflows.view(owner.id, id);
  const invalid = [
    ["tailoring", "tailor", { summary: "unknown-resume-fact", bullets: [] }],
    ["interview", "interviewPractice", { questions: Array.from({ length: 5 }, () => ({ template: "fundamentals", source: 999 })) }],
    ["career", "careerRoadmap", { items: [{ source: 19, action: "practice", resourceIds: [] }] }],
  ];
  assert.equal(await workflows.processOne(), false);
  for (const [kind, method, output] of invalid) {
    const call = t.mock.method(FakeResumeProvider.prototype, method, () => output);
    const approved = await workflows.approve(owner.id, id, kind, { consent: true, revision, provider: "fake" });
    assert.equal(await workflows.processOne(), true);
    const step = await db.applicationWorkflowStep.findUniqueOrThrow({ where: { id: approved.id } });
    assert.equal(step.state, "failed");
    assert.equal(step.result, null);
    assert.equal(call.mock.callCount(), 1);
  }
  assert.equal((await allowance.status(owner.id)).remaining, 27);
  assert.equal(await db.resume.count({ where: { userId: owner.id } }), 1);
  t.diagnostic("Unsupported provider recipes rejected: 3 of 3. Published resume versions after rejection: 0.");
});
