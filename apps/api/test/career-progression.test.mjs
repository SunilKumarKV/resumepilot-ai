import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { progression as buildProgression } from "../dist/career/progression.js";
import { sections } from "../dist/analysis/schema.js";
import { AppModule } from "../dist/app.module.js";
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

test("grounds progression in reviewed skills and an owned target job", async (t) => {
  const { db, send, candidate } = await setup(t);
  const owner = await candidate();
  const other = await candidate();
  const resume = await db.resume.create({ data: {
    userId: owner.id, fileName: "Synthetic.pdf", fileSize: 42, extractedText: "",
  } });
  const job = await db.jobDescription.create({ data: {
    userId: owner.id, title: "Junior developer", description: "Synthetic job",
    requiredSkills: ["JavaScript", "JS", "SQL"], preferredSkills: ["SQL", "Testing"],
  } });
  const path = "/career/progression";
  const input = { resumeId: resume.id, jobSource: "private", jobId: job.id };
  assert.equal((await send(path, "POST", input)).status, 401);
  assert.equal((await send(path, "POST", input, other.cookie)).status, 404);
  const otherResume = await db.resume.create({ data: {
    userId: other.id, fileName: "Private.pdf", fileSize: 42, extractedText: "",
  } });
  assert.equal((await send(path, "POST", { ...input, resumeId: otherResume.id }, other.cookie)).status, 404);
  assert.equal((await send(path, "POST", { ...input, resumeId: otherResume.id }, owner.cookie)).status, 404);
  assert.equal((await send(path, "POST", input, owner.cookie, "https://invalid.example")).status, 403);
  const empty = await send(path, "POST", input, owner.cookie);
  assert.equal(empty.status, 200);
  assert.equal((await empty.json()).currentLevel, "Insufficient evidence");

  await db.resumeAnalysis.create({ data: { resumeId: resume.id, edits: {
    ...Object.fromEntries(sections.map((section) => [section, { hidden: [], entries: [] }])),
    skills: { hidden: [], entries: [{ id: randomUUID(), name: "JS", details: null }] },
  } } });
  const result = await send(path, "POST", input, owner.cookie);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  const progression = await result.json();
  assert.equal(progression.currentLevel, "Some listed required skills evidenced");
  assert.equal(progression.nextRole, "Junior developer");
  assert.deepEqual(progression.covered, [{ requirement: "JavaScript", name: "JS", excerpt: null }]);
  assert.deepEqual(progression.skillsToAdd, [
    { skill: "SQL", priority: "required" }, { skill: "Testing", priority: "preferred" },
  ]);
  assert.deepEqual(progression.milestones.map(({ skill, week }) => [skill, week]), [["SQL", 1], ["Testing", 2]]);
});

test("dates milestones from the reference day without inferring seniority", () => {
  const target = { title: "Developer", requiredSkills: ["JavaScript"], preferredSkills: ["SQL"] };
  const result = buildProgression(
    [{ name: "JS", excerpt: "Built a dashboard using JS" }], target, new Date("2026-12-27T23:30:00Z"),
  );
  assert.equal(result.currentLevel, "All listed required skills evidenced");
  assert.equal(result.covered[0].excerpt, "Built a dashboard using JS");
  assert.equal(result.milestones[0].date, "2027-01-03");
  assert.equal(buildProgression([{ name: "Java", excerpt: null }], target).currentLevel, "Insufficient evidence");
});
