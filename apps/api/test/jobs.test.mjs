import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";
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

async function startApp(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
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
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, baseUrl), {
      method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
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
