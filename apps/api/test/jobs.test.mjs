import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { FakeResumeProvider } from "../dist/analysis/providers.js";
import { verifyJobDraft, fakeJobDraft } from "../dist/jobs/job-analysis.js";
import { seedJobCatalog } from "../dist/jobs/catalog.seed.js";

const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const posting = {
  title: "  Junior Web Developer  ",
  description: "  Original posting\n\n<p>Write accessible interfaces.</p>  ",
  company: "  Demo Employer  ",
  requiredSkills: [" Git ", "git", "  JavaScript  "],
  preferredSkills: ["javascript", "React", " react ", "Git"],
  minimumExperienceYears: 0,
  experienceNote: "  Training provided.  ",
};

async function startApp(t, provider) {
  const previous = process.env.AI_PROVIDER;
  if (provider) process.env.AI_PROVIDER = provider;
  let app;
  try {
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  } finally {
    if (previous === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = previous;
  }
  const database = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try {
      await database.user.deleteMany({ where: { email: { in: emails } } });
    } finally {
      await app.close();
    }
  });

  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();
  function request(path, { method = "GET", cookie, body, requestOrigin = origin } = {}) {
    const headers = new Headers({ Origin: requestOrigin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined && !(body instanceof FormData)) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, baseUrl), {
      method, headers, body: body instanceof FormData ? body : JSON.stringify(body), signal: AbortSignal.timeout(10_000),
    });
  }

  async function candidate() {
    const email = `jobs-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-Passphrase-2026" };
    const registered = await request("/auth/register", {
      method: "POST", body: { ...credentials, displayName: "Synthetic Candidate" },
    });
    assert.equal(registered.status, 201);
    const signedIn = await request("/auth/login", { method: "POST", body: credentials });
    assert.equal(signedIn.status, 200);
    return signedIn.headers.get("set-cookie").split(";")[0];
  }

  return { database, request, candidate };
}

test("private jobs preserve original text, normalize skills, and distinguish zero from unspecified experience", async (t) => {
  const { request, candidate } = await startApp(t);
  const cookie = await candidate();
  const created = await request("/jobs", { method: "POST", cookie, body: posting });
  assert.equal(created.status, 201);
  const job = await created.json();
  assert.equal(job.title, "Junior Web Developer");
  assert.equal(job.description, posting.description);
  assert.equal(job.company, "Demo Employer");
  assert.equal(job.location, null);
  assert.deepEqual(job.requiredSkills, ["Git", "JavaScript"]);
  assert.deepEqual(job.preferredSkills, ["React"]);
  assert.equal(job.minimumExperienceYears, 0);
  assert.equal(job.experienceNote, "Training provided.");

  const list = await request("/jobs", { cookie });
  assert.equal(list.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await list.json()).map(({ id, minimumExperienceYears }) => [id, minimumExperienceYears]), [[job.id, 0]]);
  const detail = await request(`/jobs/${job.id}`, { cookie });
  assert.equal(detail.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await detail.json(), job);

  const updated = await request(`/jobs/${job.id}`, {
    method: "PUT", cookie, body: { title: "Updated role", description: job.description },
  });
  assert.equal(updated.status, 200);
  const edits = await updated.json();
  assert.deepEqual(edits.requiredSkills, []);
  assert.deepEqual(edits.preferredSkills, []);
  assert.equal(edits.minimumExperienceYears, null);
  assert.equal(edits.description, posting.description);
});

test("job validation, authentication, ownership, Origin and deletion are enforced", async (t) => {
  const { request, candidate } = await startApp(t);
  const cookie = await candidate();
  const other = await candidate();
  const created = await request("/jobs", { method: "POST", cookie, body: posting });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const path = `/jobs/${id}`;

  for (const [method, body] of [["GET", undefined], ["PUT", posting], ["DELETE", undefined]]) {
    assert.equal((await request(path, { method, body })).status, 401);
    assert.equal((await request(path, { method, body, cookie: other })).status, 404);
  }
  assert.deepEqual(await (await request("/jobs", { cookie: other })).json(), []);
  assert.equal((await request("/jobs", { method: "POST", body: posting })).status, 401);
  assert.equal((await request("/job-catalog")).status, 401);

  for (const [route, method, body] of [["/jobs", "POST", posting], [path, "PUT", posting], [path, "DELETE", undefined]]) {
    const blocked = await request(route, { method, cookie, body, requestOrigin: "https://other.example.test" });
    assert.equal(blocked.status, 403);
  }

  const invalid = await request("/jobs", { method: "POST", cookie, body: {
    title: " ", description: "x".repeat(20_001), minimumExperienceYears: -1,
    requiredSkills: ["x".repeat(81)], company: "x".repeat(121),
  } });
  assert.equal(invalid.status, 400);
  assert.deepEqual(Object.keys((await invalid.json()).fields).sort(), [
    "company", "description", "minimumExperienceYears", "requiredSkills", "title",
  ]);
  for (const invalidFields of [{ minimumExperienceYears: "0" }, { minimumExperienceYears: 51 }, { userId: randomUUID() }]) {
    assert.equal((await request(path, { method: "PUT", cookie, body: { ...posting, ...invalidFields } })).status, 400);
  }

  assert.equal((await request(path, { method: "DELETE", cookie })).status, 204);
  assert.equal((await request(path, { cookie })).status, 404);
  assert.equal((await request(path, { method: "DELETE", cookie })).status, 404);
});

test("catalog seed is idempotent and edits to a private copy leave the sample intact", async (t) => {
  const { database, request, candidate } = await startApp(t);
  const cookie = await candidate();
  const other = await candidate();
  await seedJobCatalog(database);
  const catalog = () => database.catalogJob.findMany({ orderBy: { id: "asc" } });
  const initial = await catalog();
  await seedJobCatalog(database);
  assert.deepEqual(await catalog(), initial);
  assert.equal(initial.length, 4);

  const listings = await (await request("/job-catalog", { cookie })).json();
  assert.ok(listings.every((listing) => listing.sample === true));
  assert.equal(listings.find(({ title }) => title === "Junior Developer").minimumExperienceYears, 0);
  assert.equal(listings.find(({ title }) => title === "QA Trainee").minimumExperienceYears, null);
  const id = listings.find(({ title }) => title === "Junior Developer").id;
  const samplePath = `/job-catalog/${id}`;
  const original = await (await request(samplePath, { cookie })).json();

  assert.equal((await request(`${samplePath}/copy`, { method: "POST" })).status, 401);
  assert.equal((await request(`${samplePath}/copy`, {
    method: "POST", cookie, requestOrigin: "https://other.example.test",
  })).status, 403);

  const copied = await request(`${samplePath}/copy`, { method: "POST", cookie });
  assert.equal(copied.status, 201);
  const copy = await copied.json();
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.description, original.description);
  assert.equal(copy.practice, true);
  assert.deepEqual(copy.requiredSkills, original.requiredSkills);
  assert.equal(copy.minimumExperienceYears, 0);
  assert.equal((await request(`/jobs/${copy.id}`, { cookie: other })).status, 404);
  assert.equal((await request(`/jobs/${original.id}`, { method: "PUT", cookie, body: posting })).status, 404);
  assert.equal((await request(`/jobs/${copy.id}`, { method: "PUT", cookie, body: posting })).status, 200);
  assert.deepEqual(await (await request(samplePath, { cookie: other })).json(), original);

  await seedJobCatalog(database);
  assert.deepEqual(await catalog(), initial);
  assert.equal((await (await request(`/jobs/${copy.id}`, { cookie })).json()).title, "Junior Web Developer");
});

test("reviews pasted and imported PDF or DOCX text and saves only for the owner", async (t) => {
  const { request, candidate } = await startApp(t, "fake");
  const owner = await candidate();
  const other = await candidate();
  const upload = async (extension, requestOrigin = origin) => {
    const name = `job-description.${extension}`;
    const file = await readFile(new URL(`./fixtures/${name}`, import.meta.url));
    const body = new FormData();
    body.set("file", new Blob([file]), name);
    return request("/jobs/extract-document", { method: "POST", cookie: owner, body, requestOrigin });
  };
  assert.equal((await upload("docx", "https://other.example.test")).status, 403);
  const analyzed = async (description) => request("/jobs/analyze", {
    method: "POST", cookie: owner, body: { description, consent: true, provider: "fake" },
  });
  const pasted = await analyzed("Title: Junior Platform Engineer\nRequired skills: Git\nPreferred skills: React");
  assert.equal(pasted.status, 200);
  const manual = await pasted.json();
  assert.equal(manual.minimumExperienceYears, null);
  assert.deepEqual(manual.preferredSkills, ["React"]);

  for (const extension of ["pdf", "docx"]) {
    const extracted = await upload(extension);
    assert.equal(extracted.status, 200);
    assert.equal(extracted.headers.get("cache-control"), "private, no-store");
    const { description, format } = await extracted.json();
    assert.equal(format, extension);
    const response = await analyzed(description);
    assert.equal(response.status, 200);
    const review = await response.json();
    assert.deepEqual(review.requiredSkills, ["Git", "TypeScript"]);
    assert.deepEqual(review.preferredSkills, ["React"]);
    assert.equal(review.minimumExperienceYears, 0);
    if (extension !== "docx") continue;
    assert.equal(review.requirements.education, "Bachelor degree or equivalent training");
    assert.equal(review.requirements.responsibilities, "Document release steps");
    assert.equal(review.requirements.industry, "Developer tools");
    assert.match(review.requirements.keywords, /release automation/u);
    const saved = await request("/jobs", { method: "POST", cookie: owner, body: {
      title: review.title, description, requiredSkills: ["Git", "JavaScript"], preferredSkills: review.preferredSkills,
      minimumExperienceYears: review.minimumExperienceYears, requirements: review.requirements,
    } });
    assert.equal(saved.status, 201);
    const job = await saved.json();
    assert.deepEqual(job.requiredSkills, ["Git", "JavaScript"]);
    assert.equal((await request(`/jobs/${job.id}`, { cookie: other })).status, 404);
    assert.deepEqual((await (await request(`/jobs/${job.id}`, { cookie: owner })).json()).requirements, review.requirements);
  }
});

test("checks verbatim excerpts, avoids partial skills and keeps alternatives for review", () => {
  const text = "Title: Engineer\nRequired skills: JavaScript\nPreferred skills: React\nExperience: 2–4 years or equivalent training";
  const output = fakeJobDraft(text);
  output.facts.push(
    { field: "requiredSkills", value: "SQL", excerpt: "Required skills: SQL" },
    { field: "requiredSkills", value: "Java", excerpt: "Required skills: JavaScript" },
    { field: "requiredSkills", value: "React", excerpt: "Preferred skills: React" },
  );
  const draft = verifyJobDraft(output, text);
  assert.deepEqual(draft.requiredSkills, ["JavaScript"]);
  assert.deepEqual(draft.preferredSkills, ["React"]);
  assert.equal(draft.facts.find(({ value, field }) => value === "React" && field === "requiredSkills").needsReview, true);
  const optional = "Required skills: Git is not required";
  assert.deepEqual(verifyJobDraft({ facts: [{ field: "requiredSkills", value: "Git", excerpt: optional }] }, optional).requiredSkills, []);
  assert.equal(draft.minimumExperienceYears, null);
  assert.match(draft.requirements.experience, /2–4 years or equivalent training/u);
  const range = "Experience: 2–4 years";
  assert.equal(verifyJobDraft(fakeJobDraft(range), range).minimumExperienceYears, 2);
  const clip = "Experience: 3 years or equivalent qualifications";
  assert.equal(verifyJobDraft({ facts: [{ field: "experience", value: "3 years", excerpt: "Experience: 3 years" }] }, clip).minimumExperienceYears, null);
  assert.throws(() => verifyJobDraft({ facts: ["malformed"] }, text));
});

test("malformed provider output returns a safe error and leaves the job list unchanged", async (t) => {
  const { request, candidate } = await startApp(t, "fake");
  const owner = await candidate();
  t.mock.method(FakeResumeProvider.prototype, "analyzeJob", async () => ({ unexpected: "sensitive sentinel" }));
  const response = await request("/jobs/analyze", { method: "POST", cookie: owner, body: {
    description: "Title: Engineer", consent: true, provider: "fake",
  } });
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /sensitive sentinel/u);
  assert.deepEqual(await (await request("/jobs", { cookie: owner })).json(), []);
});

test("manual save and document preview remain available with AI disabled", async (t) => {
  const { request, candidate } = await startApp(t, "disabled");
  const owner = await candidate();
  assert.deepEqual(await (await request("/jobs/intake", { cookie: owner })).json(), { provider: "disabled" });
  assert.equal((await request("/jobs/analyze", { method: "POST", cookie: owner, body: {
    description: posting.description, consent: true, provider: "fake",
  } })).status, 503);
  const data = new FormData();
  data.set("file", new Blob([await readFile(new URL("./fixtures/job-description.docx", import.meta.url))]), "job.docx");
  assert.equal((await request("/jobs/extract-document", { method: "POST", cookie: owner, body: data })).status, 200);
  assert.equal((await request("/jobs", { method: "POST", cookie: owner, body: posting })).status, 201);
});

test("production hides previously seeded practice jobs, copies and fixture imports from discovery and direct access", async (t) => {
  const { database, request, candidate } = await startApp(t, "fake");
  await seedJobCatalog(database);
  const cookie = await candidate();
  const [practice] = await database.catalogJob.findMany({ take: 1 });
  const copy = await request(`/job-catalog/${practice.id}/copy`, { method: "POST", cookie });
  assert.equal(copy.status, 201);
  const { id: privateCopyId } = await copy.json();
  const synthetic = await database.campusJob.create({ data: {
    title: "Synthetic discovery fixture", description: "Fixture", status: "published",
    provider: "Synthetic feed", externalId: randomUUID(), requiredSkills: [], preferredSkills: [],
  } });
  const previous = { NODE_ENV: process.env.NODE_ENV, SHOW_PRACTICE_JOBS: process.env.SHOW_PRACTICE_JOBS, SHOW_SAMPLE_CONTENT: process.env.SHOW_SAMPLE_CONTENT };
  process.env.NODE_ENV = "production";
  delete process.env.SHOW_PRACTICE_JOBS;
  try {
    await seedJobCatalog({ $transaction() { assert.fail("Production cannot seed the practice catalog"); } });
    for (const path of [`/job-catalog/${practice.id}`, `/jobs/${privateCopyId}`, `/live-jobs/${synthetic.id}`]) {
      assert.equal((await request(path, { cookie })).status, 404, path);
    }
    assert.equal((await request(`/job-catalog/${practice.id}/copy`, { cookie, method: "POST" })).status, 404);
    assert.deepEqual(await (await request("/job-catalog", { cookie })).json(), []);
    assert.ok(!(await (await request("/jobs", { cookie })).json()).some(({ id }) => id === privateCopyId));
    assert.ok(!(await (await request("/campus-jobs", { cookie })).json()).some(({ id }) => id === synthetic.id));
    assert.deepEqual((await (await request("/live-jobs?q=Synthetic%20discovery%20fixture", { cookie })).json()).listings, []);
    process.env.SHOW_SAMPLE_CONTENT = "true";
    process.env.SHOW_PRACTICE_JOBS = "true";
    assert.equal((await request(`/job-catalog/${practice.id}`, { cookie })).status, 404);
    process.env.NODE_ENV = "test";
    const restored = await request(`/job-catalog/${practice.id}`, { cookie });
    assert.equal(restored.status, 200);
    assert.equal((await restored.json()).sourceKind, "practice");
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await database.campusJob.delete({ where: { id: synthetic.id } });
  }
});

test("live discovery validates filters and paginates newest eligible matches", async (t) => {
  const { database, request, candidate } = await startApp(t);
  const cookie = await candidate();
  const company = `Harbor ${randomUUID()}`.slice(0, 42);
  const fields = { company, provider: "Adzuna:gb", description: "Fixture", location: "New York",
    employmentType: "Full-time", workMode: "Hybrid", status: "published" };
  const today = new Date(new Date().toISOString().slice(0, 10));
  const yesterday = new Date(+today - 86_400_000);
  const newer = await database.campusJob.create({ data: { ...fields, title: "Newer", postingDate: today, externalId: randomUUID() } });
  const older = await database.campusJob.create({ data: { ...fields, title: "Older", postingDate: yesterday, externalId: randomUUID() } });
  await database.campusJob.createMany({ data: [
    { ...fields, title: "Closed", status: "closed", postingDate: today, externalId: randomUUID() },
    { ...fields, title: "Duplicate", duplicateOfId: newer.id, postingDate: today, externalId: randomUUID() },
    { ...fields, title: "Other work mode", workMode: "Remote", postingDate: today, externalId: randomUUID() },
  ] });
  t.after(() => database.campusJob.deleteMany({ where: { company } }));
  const filters = new URLSearchParams({ company: company.toLowerCase(), location: "York", workMode: "Hybrid",
    employmentType: "Full-time", source: "adzuna", postedWithin: "7d", limit: "1" });
  const first = await request(`/live-jobs?${filters}`, { cookie });
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.deepEqual(result.listings.map(({ id }) => id), [newer.id]);
  assert.equal(result.nextPage, 2);
  const second = await (await request(`/live-jobs?${filters}&page=2`, { cookie })).json();
  assert.deepEqual(second.listings.map(({ id }) => id), [older.id]);
  assert.equal(second.nextPage, null);
  for (const invalid of ["limit=51", "postedWithin=year", "source=invalid", "sort=match", "page=-1", "extra=1"]) {
    assert.equal((await request(`/live-jobs?${invalid}`, { cookie })).status, 400, invalid);
  }
});

test("private pasted jobs store an optional link and control-free literal text", async (t) => {
  const { request, candidate } = await startApp(t);
  const cookie = await candidate();
  const response = await request("/jobs", { method: "POST", cookie, body: {
    title: "Reviewable posting", company: "Example", description: "<script>literal</script>\u0000\u202e\nSQL",
    originalUrl: "https://www.linkedin.com/jobs/view/123",
  } });
  assert.equal(response.status, 201);
  const job = await response.json();
  assert.equal(job.description, "<script>literal</script>\nSQL");
  assert.equal(job.originalUrl, "https://www.linkedin.com/jobs/view/123");
});

test("URL import rejects denied sites and applies a daily account quota", async (t) => {
  const { request, candidate } = await startApp(t);
  const cookie = await candidate();
  const options = { method: "POST", cookie, body: { url: "https://www.naukri.com/jobs/123" } };
  for (let index = 0; index < 10; index++) {
    const response = await request("/jobs/import-url", options);
    assert.equal(response.status, 422);
    assert.equal((await response.json()).code, "job_import_denied");
  }
  assert.equal((await request("/jobs/import-url", options)).status, 429);
});

test("reviewed URL imports remain private and enforce the excerpt limit on save and edit", async (t) => {
  const { request, candidate } = await startApp(t);
  const cookie = await candidate();
  const other = await candidate();
  const body = { title: "Reviewed private import", description: "SQL required.",
    importedFromUrl: true, originalUrl: "https://example.com/jobs/123" };
  const result = await request("/jobs", { method: "POST", cookie, body });
  assert.equal(result.status, 201);
  const job = await result.json();
  assert.equal(job.importedFromUrl, true);
  assert.equal((await request(`/jobs/${job.id}`, { cookie: other })).status, 404);
  assert.equal((await request(`/jobs/${job.id}`, {
    method: "PUT", cookie, body: { title: body.title, description: "x".repeat(601) },
  })).status, 422);
});
