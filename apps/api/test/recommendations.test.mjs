import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { emptyExtraction } from "../dist/analysis/schema.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { seedJobCatalog } from "../dist/jobs/catalog.seed.js";
import { explainGaps } from "../dist/matching/gaps.js";
import { rankCatalog } from "../dist/matching/recommendations.js";
import { scoreMatch } from "../dist/matching/score.js";

function evidence(name, details = null) {
  return { id: randomUUID(), name, details, origin: "candidate" };
}

function profile(skills = [], workExperience = []) {
  return { skills: skills.map((name) => evidence(name)), education: [], projects: [], internships: [], workExperience, certifications: [] };
}

function job(id, options = {}) {
  return {
    id, title: "Frontend Developer", company: null,
    requiredSkills: [], preferredSkills: [], minimumExperienceYears: null, ...options,
  };
}

test("catalog uses unrounded scores before stable ID ties and retains scorable zeroes", () => {
  const known = Array.from({ length: 15 }, (_, index) => `Known ${index}`);
  const unknown = Array.from({ length: 16 }, (_, index) => `Unknown ${index}`);
  const lower = job("a-lower", { requiredSkills: [...known.slice(0, 14), ...unknown.slice(0, 15)] });
  const higher = job("z-higher", { requiredSkills: [...known, ...unknown] });
  const tie = job("b-tie", { requiredSkills: [...known, ...unknown] });
  const zero = job("zero", { requiredSkills: ["Java"] });
  const empty = job("excluded", { minimumExperienceYears: 0 });
  const ranked = rankCatalog(profile(known), [lower, higher, zero, empty, tie]);
  assert.deepEqual(ranked.map(({ id, score }) => [id, score]), [
    ["b-tie", 48], ["z-higher", 48], ["a-lower", 48], ["zero", 0],
  ]);
  assert.equal(ranked[0].unroundedScore, ranked[1].unroundedScore);
  assert.ok(ranked[1].unroundedScore > ranked[2].unroundedScore);
  assert.ok(ranked.every(({ sample }) => sample === true));
  assert.deepEqual(rankCatalog(profile(known), [empty, job("unspecified")]), []);
  assert.deepEqual(rankCatalog(profile(known), []), []);
});

test("gaps use scorer aliases, deduplicate requirements, and distinguish experience evidence", () => {
  const requirements = job("frontend", {
    requiredSkills: ["JS", "JavaScript", "Git", " git "],
    preferredSkills: ["javascript", "React", "React"],
    minimumExperienceYears: 1,
  });

  const unknown = explainGaps(scoreMatch(profile(["JavaScript"]), requirements));
  assert.deepEqual(unknown.map(({ category }) => category), ["required", "experience", "preferred"]);
  assert.deepEqual(unknown.flatMap(({ items }) => items.map(({ requirement }) => requirement)), [
    "Git", "Minimum 1 year of relevant experience", "React",
  ]);
  assert.match(unknown[1].items[0].reason, /no qualifying dated work/);
  assert.match(unknown[1].items[0].nextStep, /actual start and end months/);

  const dated = profile(["JavaScript"], [evidence("Frontend Developer", "JS; 2024-01 to 2024-03")]);
  const partial = explainGaps(scoreMatch(dated, requirements));
  assert.match(partial[1].items[0].reason, /3 relevant months, below/);
  assert.match(partial[1].items[0].nextStep, /using its actual dates/);

  const completed = profile(["JS", "Git", "React"], [
    evidence("Frontend Developer", "JS; 2024-01 to 2024-12"),
  ]);
  assert.deepEqual(explainGaps(scoreMatch(completed, requirements)), []);

  const [highlight] = rankCatalog(profile(["JavaScript"]), [{
    ...requirements, requiredSkills: ["JavaScript", "Git", "SQL", "Docker"],
  }]);
  assert.deepEqual(highlight.strongestMatches, ["JavaScript"]);
  assert.deepEqual(highlight.requiredCoverage, { matched: 1, total: 4 });
  assert.deepEqual(highlight.priorityGaps.map(({ category }) => category), ["required"]);
  assert.equal(highlight.priorityGaps[0].items.length, 3);
});

test("recommendations respect resume ownership, stay in parity with Compare, and update after saved edits", async (t) => {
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
    const email = `recommendations-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-Passphrase-2026" };
    const registered = await request("/auth/register", {
      method: "POST", body: { ...credentials, displayName: "Synthetic Candidate" },
    });
    assert.equal(registered.status, 201);
    const signedIn = await request("/auth/login", { method: "POST", body: credentials });
    assert.equal(signedIn.status, 200);
    return { id: (await registered.json()).id, cookie: signedIn.headers.get("set-cookie").split(";")[0] };
  }

  await seedJobCatalog(db);
  const owner = await candidate();
  const other = await candidate();
  const text = "Skills: JS, React";
  const { id: resumeId } = await db.resume.create({
    data: { userId: owner.id, fileName: "Synthetic developer.pdf", fileSize: 100, extractedText: text },
  });
  const body = { resumeId };
  const recommend = (cookie) => request("/recommendations", { method: "POST", body, cookie });

  assert.equal((await recommend()).status, 401);
  assert.equal((await recommend(other.cookie)).status, 404);
  assert.equal((await request("/recommendations", {
    method: "POST", body, cookie: owner.cookie, requestOrigin: "https://other.example.test",
  })).status, 403);
  const missing = await recommend(owner.cookie);
  assert.equal(missing.status, 422);
  assert.equal((await missing.json()).code, "resume_profile_missing");

  await db.resumeAnalysis.create({
    data: {
      resumeId,
      extraction: {
        ...emptyExtraction(),
        skills: ["JS", "React"].map((name) => ({ name, details: null, sourceExcerpt: text })),
      },
    },
  });
  const response = await recommend(owner.cookie);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const result = await response.json();
  assert.equal(result.status, "ranked");
  assert.ok(result.matches.some(({ score }) => score === 0));
  const [top] = result.matches;
  assert.equal(top.title, "Junior Developer");
  assert.equal(top.score, 50);
  assert.deepEqual(top.requiredCoverage, { matched: 1, total: 2 });
  assert.deepEqual(top.strongestMatches, ["JavaScript", "React"]);
  assert.equal(top.priorityGaps[0].items[0].requirement, "Git");

  const compare = async (jobId, jobSource) => {
    const response = await request("/compare", {
      method: "POST", cookie: owner.cookie, body: { resumeId, jobId, jobSource },
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const sample = await compare(top.id, "sample");
  assert.equal(sample.score, top.score);
  assert.equal(sample.unroundedScore, top.unroundedScore);
  assert.deepEqual(sample.gaps, top.priorityGaps);

  const privateJob = await db.jobDescription.create({
    data: {
      userId: owner.id, title: "Private frontend role", description: "Synthetic gap verification",
      requiredSkills: ["JavaScript", "JS", "Git"], preferredSkills: ["git", "SQL"], minimumExperienceYears: 1,
    },
  });
  const privateResult = await compare(privateJob.id, "private");
  assert.deepEqual(privateResult.gaps.map(({ category }) => category), ["required", "experience", "preferred"]);
  assert.deepEqual(privateResult.gaps[2].items.map(({ requirement }) => requirement), ["SQL"]);

  const analysisPath = `/resumes/${resumeId}/analysis`;
  const analysis = await (await request(analysisPath, { cookie: owner.cookie })).json();
  const edited = await request(analysisPath, {
    method: "PATCH", cookie: owner.cookie, body: {
      editVersion: analysis.editVersion,
      edits: { ...analysis.edits, skills: {
        ...analysis.edits.skills,
        entries: [{ id: randomUUID(), name: "Git", details: "Coursework" }],
      } },
    },
  });
  assert.equal(edited.status, 200);
  const [updated] = (await (await recommend(owner.cookie)).json()).matches;
  assert.equal(updated.score, 89);
  assert.equal(updated.priorityGaps[0].category, "preferred");
  assert.equal((await compare(updated.id, "sample")).score, updated.score);
  assert.equal((await recommend(other.cookie)).status, 404);
});
