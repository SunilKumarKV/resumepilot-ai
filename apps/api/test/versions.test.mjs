import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { emptyExtraction } from "../dist/analysis/schema.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { seedJobCatalog } from "../dist/jobs/catalog.seed.js";

test("compares owned uploads on equal terms and preserves saved reports", async (t) => {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

  function request(path, { cookie, body, requestOrigin = origin } = {}) {
    const headers = new Headers({ Origin: requestOrigin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), {
      method: body === undefined ? "GET" : "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
    });
  }

  async function candidate() {
    const email = `versions-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-Version-2026" };
    const account = await request("/auth/register", { body: { ...credentials, displayName: "Synthetic candidate" } });
    assert.equal(account.status, 201);
    const login = await request("/auth/login", { body: credentials });
    assert.equal(login.status, 200);
    return { id: (await account.json()).id, cookie: login.headers.get("set-cookie").split(";")[0] };
  }

  function resume(owner, name, skills, candidateSkill) {
    const section = () => ({ entries: [], hidden: [] });
    const edits = candidateSkill ? {
      skills: { hidden: [], entries: [{ id: randomUUID(), name: candidateSkill, details: null }] },
      projects: section(), education: section(), internships: section(), workExperience: section(), certifications: section(),
    } : undefined;
    return db.resume.create({ data: {
      userId: owner.id, fileName: name, fileSize: 100, extractedText: `Skills: ${skills?.join(", ") ?? ""}`,
      ...(skills && { analysis: { create: {
        edits,
        extraction: { ...emptyExtraction(), skills: skills.map((name) => ({ name, details: null, sourceExcerpt: `Skills: ${skills.join(", ")}` })) },
      } } }),
    } });
  }

  const owner = await candidate();
  const other = await candidate();
  const [before, after, aliasOnly, missing, foreign] = await Promise.all([
    resume(owner, "Before.pdf", ["JS", "React"]),
    resume(owner, "After.pdf", ["JavaScript"], "Git"),
    resume(owner, "Alias only.pdf", ["JavaScript", "React"]),
    resume(owner, "Missing.pdf"),
    resume(other, "Private other.pdf", ["Git"]),
  ]);
  await seedJobCatalog(db);
  const sample = await db.catalogJob.findFirstOrThrow({ where: { title: "Junior Developer" } });
  const selection = { jobId: sample.id, jobSource: "sample" };
  const inputs = { ...selection, beforeId: before.id, afterId: after.id };
  const cookie = owner.cookie;
  const dual = (body, options = {}) => request("/compare-versions", { body, cookie, ...options });
  const single = async (resumeId) => {
    const response = await request("/compare", { cookie, body: { ...selection, resumeId } });
    assert.equal(response.status, 200);
    const { comparisonToken, ...result } = await response.json();
    assert.match(comparisonToken, /^[a-f0-9]{64}$/);
    return { comparisonToken, result };
  };

  const earlier = await single(before.id);
  const later = await single(after.id);
  const result = await dual(inputs);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  const compared = await result.json();
  assert.deepEqual(compared.before.result, earlier.result);
  assert.deepEqual(compared.after.result, later.result);
  assert.equal(compared.before.result.score, 50);
  assert.equal(compared.after.result.score, 78);
  assert.equal(compared.delta, 28);
  assert.deepEqual(compared.changes.map(({ id, kind, remaining }) => [id, kind, remaining]), [
    ["required:javascript", "wording", false], ["required:git", "new", false],
    ["preferred:react", "lost", true], ["preferred:sql", "unchanged", true],
  ]);
  assert.equal(compared.after.result.components.required.requirements[1].evidence[0].origin, "candidate");

  const equal = await (await dual({ ...inputs, afterId: aliasOnly.id })).json();
  assert.equal(equal.delta, 0);
  assert.ok(equal.changes.some(({ id, kind }) => id === "required:javascript" && kind === "wording"));
  assert.ok(equal.changes.every(({ kind }) => kind !== "new" && kind !== "lost"));
  assert.equal((await (await dual({ ...inputs, beforeId: after.id, afterId: before.id })).json()).delta, -28);

  const privateJob = (userId) => db.jobDescription.create({ data: {
    userId, title: "Synthetic job", description: "No stated requirements.",
  } });
  const [empty, otherJob] = await Promise.all([privateJob(owner.id), privateJob(other.id)]);
  const unscorable = await (await dual({ ...inputs, jobSource: "private", jobId: empty.id })).json();
  assert.equal(unscorable.delta, null);
  assert.equal(unscorable.after.result.message, "Insufficient job requirements");
  assert.deepEqual(unscorable.changes, []);

  const missingResponse = await dual({ ...inputs, afterId: missing.id });
  assert.equal(missingResponse.status, 422);
  assert.deepEqual((await missingResponse.json()).missing, [{ id: missing.id, side: "After" }]);
  assert.equal((await dual({ ...inputs, afterId: before.id.toUpperCase() })).status, 400);
  assert.equal((await dual({ ...inputs, beforeId: foreign.id })).status, 404);
  assert.equal((await dual({ ...inputs, afterId: foreign.id })).status, 404);
  assert.equal((await dual({ ...inputs, afterId: missing.id, jobSource: "private", jobId: otherJob.id })).status, 404);
  assert.equal((await dual(inputs, { cookie: null })).status, 401);
  assert.equal((await dual(inputs, { requestOrigin: "https://unexpected.example.test" })).status, 403);

  const saved = await request("/saved-analyses", { cookie, body: {
    ...selection, resumeId: before.id, requestId: randomUUID(), comparisonToken: earlier.comparisonToken,
  } });
  assert.equal(saved.status, 200);
  const { id } = await saved.json();
  await dual(inputs);
  const report = await (await request(`/saved-analyses/${id}`, { cookie })).json();
  assert.deepEqual(report.snapshot.result, earlier.result);
});
