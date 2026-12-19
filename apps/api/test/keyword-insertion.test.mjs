import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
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

test("keyword publication accepts only grounded alias replacements", async (t) => {
  const { db, send, candidate } = await setup(t);
  const owner = await candidate();
  const other = await candidate();
  const resume = await db.resume.create({ data: {
    userId: owner.id, fileName: "Synthetic.pdf", fileSize: 42, extractedText: "JS",
    analysis: { create: { edits: Object.fromEntries(sections.map((section) => [section, {
      hidden: [], entries: section === "skills" ? [{ id: randomUUID(), name: "JS", details: null }] : [],
    }])) } },
  } });
  const job = await db.jobDescription.create({ data: {
    userId: owner.id, title: "Developer", description: "Synthetic listing",
    requiredSkills: ["JavaScript", "Java"], requirements: { keywords: "Kotlin" },
  } });
  const data = { resumeId: resume.id, jobId: job.id, jobSource: "private" };
  assert.equal((await send("/keyword-insertion", "POST", data, other.cookie)).status, 404);
  const response = await send("/keyword-insertion", "POST", data, owner.cookie);
  assert.equal(response.status, 201);
  const { proposals, revision } = await response.json();
  assert.deepEqual(proposals.find(({ keyword }) => keyword === "JavaScript"), {
    keyword: "JavaScript", index: 0, original: "JS", suggested: "JavaScript",
  });
  for (const keyword of ["Java", "Kotlin"]) {
    assert.ok(proposals.find((proposal) => proposal.keyword === keyword)?.question);
    assert.equal((await send("/keyword-insertion/publish", "POST", { ...data, revision, accepted: [keyword] }, owner.cookie)).status, 400);
  }
  assert.equal(await db.resume.count({ where: { userId: owner.id } }), 1);
  const saved = await send("/keyword-insertion/publish", "POST", { ...data, revision, accepted: ["JavaScript"] }, owner.cookie);
  assert.equal(saved.status, 201);
  const version = await db.resume.findUniqueOrThrow({ where: { id: (await saved.json()).id } });
  assert.deepEqual(version.editorSnapshot.sections.skills.map(({ name }) => name), ["JavaScript"]);
  assert.equal((await db.resume.findUniqueOrThrow({ where: { id: resume.id } })).extractedText, "JS");
});
