import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { emptyExtraction } from "../dist/analysis/schema.js";
import { DatabaseService } from "../dist/database/database.module.js";
import { seedJobCatalog } from "../dist/jobs/catalog.seed.js";
import { scoreMatch } from "../dist/matching/score.js";

function profile(overrides = {}) {
  return { skills: [], education: [], projects: [], internships: [], workExperience: [], certifications: [], ...overrides };
}

function candidateEntry(name, details = null) {
  return { id: randomUUID(), name, details, origin: "candidate" };
}

function requirements(overrides = {}) {
  return {
    title: "Frontend Developer", requiredSkills: [], preferredSkills: [], minimumExperienceYears: null, ...overrides,
  };
}

test("matches exact and aliased skills, deduplicates requirements, and keeps Java distinct from JavaScript", () => {
  const resume = profile({ skills: [
    candidateEntry("  node   js  "), candidateEntry("js"), candidateEntry("JavaScript"), candidateEntry(" React "),
  ] });
  const result = scoreMatch(resume, requirements({
    requiredSkills: ["Java", " JAVASCRIPT ", "JS", "Node.js"],
    preferredSkills: ["js", " nodejs ", "React", "react"],
  }));
  const { required, preferred } = result.components;
  assert.equal(required.matched, 2);
  assert.equal(required.total, 3);
  assert.equal(preferred.matched, 1);
  assert.equal(preferred.total, 1);
  assert.equal(required.requirements[0].status, "unevidenced");
  assert.equal(required.requirements[1].status, "matched");
  assert.equal(required.requirements[1].evidence.length, 2);
  assert.equal(required.requirements[1].evidence[0].origin, "candidate");
});

test("hand calculation yields 69% with only the final score rounded", () => {
  const resume = profile({ skills: ["JS", "Git", "SQL", "React"].map((name) => candidateEntry(name)) });
  const result = scoreMatch(resume, requirements({
    requiredSkills: ["JavaScript", "Git", "SQL", "Testing"], preferredSkills: ["React", "Docker"],
  }));
  assert.equal(result.scoringVersion, "1.0.0");
  assert.equal(result.status, "scored");
  assert.equal(result.components.required.matched, 3);
  assert.equal(result.components.required.total, 4);
  assert.equal(result.components.preferred.matched, 1);
  assert.equal(result.components.preferred.total, 2);
  assert.equal(result.components.required.rawPoints, 52.5);
  assert.equal(result.components.preferred.rawPoints, 10);
  assert.equal(result.components.experience.applicableWeight, 0);
  assert.equal(result.applicableBaseWeight, 90);
  assert.equal(result.rawPoints, 62.5);
  assert.equal(result.unroundedScore, (52.5 + 10) / 90 * 100);
  assert.equal(result.score, 69);
});

test("empty components are excluded, while applicable requirements with no coverage score zero", () => {
  for (const minimumExperienceYears of [null, 0]) {
    const empty = scoreMatch(profile(), requirements({ minimumExperienceYears }));
    assert.equal(empty.score, null);
    assert.equal(empty.unroundedScore, null);
    assert.equal(empty.message, "Insufficient job requirements");
    assert.equal(empty.components.experience.status, minimumExperienceYears === 0 ? "zero_minimum" : "unspecified");
  }

  const zero = scoreMatch(profile(), requirements({ preferredSkills: ["SQL"] }));
  assert.equal(zero.score, 0);
  assert.equal(zero.applicableBaseWeight, 20);
  assert.equal(zero.components.preferred.applicableWeight, 100);
  assert.equal(zero.components.required.applicableWeight, 0);
});

test("positive experience without a relevant closed range is not evidenced", () => {
  const resume = profile({
    skills: [candidateEntry("JavaScript")],
    workExperience: [
      candidateEntry("Frontend Developer", "JS; 2023-01 to present"),
      candidateEntry("Java Developer", "Java; 2022-01 to 2023-01"),
      candidateEntry("Frontend Developer", "JS; 2022 to 2023"),
      candidateEntry("Frontend Developer", "JS; 2 years"),
      candidateEntry("Frontend Developer", "JS; Jan 2023 – Mar 2023; May 2023 – Jun 2023"),
    ],
    projects: [candidateEntry("JS project", "Jan 2023 – Dec 2023")],
  });
  const result = scoreMatch(resume, requirements({ requiredSkills: ["JS"], minimumExperienceYears: 1 }));
  assert.equal(result.components.experience.reason, "Experience not evidenced");
  assert.equal(result.components.experience.evidence.length, 0);
  assert.equal(result.components.experience.evidencedMonths, 0);
  assert.equal(result.components.experience.rawPoints, 0);
  assert.equal(result.applicableBaseWeight, 80);
  assert.equal(result.score, 88);
});

test("overlapping relevant work and internship months count once and experience coverage is capped", () => {
  const resume = profile({
    workExperience: [{
      ...candidateEntry("Frontend Developer", "JS; 2023-01 to 2023-06"),
      origin: "ai",
      sourceExcerpt: "Frontend Developer — JS; 2023-01 to 2023-06",
    }],
    internships: [candidateEntry("Web Intern", "JavaScript; Apr 2023 – December 2023")],
  });
  const job = requirements({ requiredSkills: ["JavaScript"], minimumExperienceYears: 2 });
  const result = scoreMatch(resume, job);
  assert.equal(result.components.experience.evidencedMonths, 12);
  assert.equal(result.components.experience.coverage, 0.5);
  assert.equal(result.components.experience.rawPoints, 5);
  assert.equal(result.components.experience.status, "partial");
  assert.deepEqual(result.components.experience.evidence.map(({ from, to, origin }) => [from, to, origin]), [
    ["2023-01", "2023-06", "ai"], ["2023-04", "2023-12", "candidate"],
  ]);
  assert.match(result.components.experience.evidence[0].sourceExcerpt, /Frontend Developer/);

  const capped = scoreMatch(resume, requirements({ title: "Frontend Developer", minimumExperienceYears: 0.25 }));
  assert.equal(capped.components.experience.evidence.length, 1);
  assert.equal(capped.components.experience.coverage, 1);
  assert.equal(capped.components.experience.rawPoints, 10);
  assert.equal(capped.score, 100);
});

test("private comparison reads saved edits, checks ownership, and allows seeded sample jobs", async (t) => {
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
  const baseUrl = await app.getUrl();
  const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

  function request(path, { method = "GET", cookie, body, requestOrigin = origin } = {}) {
    const headers = new Headers({ Origin: requestOrigin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, baseUrl), {
      method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
    });
  }

  async function candidate() {
    const email = `matching-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-Passphrase-2026" };
    const registered = await request("/auth/register", {
      method: "POST", body: { ...credentials, displayName: "Synthetic Candidate" },
    });
    assert.equal(registered.status, 201);
    const { id } = await registered.json();
    const signedIn = await request("/auth/login", { method: "POST", body: credentials });
    assert.equal(signedIn.status, 200);
    return { id, cookie: signedIn.headers.get("set-cookie").split(";")[0] };
  }

  const owner = await candidate();
  const other = await candidate();
  const resume = await db.resume.create({
    data: { userId: owner.id, fileName: "Synthetic resume.pdf", fileSize: 100, extractedText: "Skills: JS, Git, SQL, React" },
  });
  const otherResume = await db.resume.create({
    data: { userId: other.id, fileName: "Other resume.pdf", fileSize: 100, extractedText: "Skills: Java" },
  });
  const jobData = {
    title: "Frontend Developer",
    description: "Synthetic role for the hand calculation.",
    requiredSkills: ["JavaScript", "Git", "SQL", "Testing"],
    preferredSkills: ["React", "Docker"],
  };
  const job = await db.jobDescription.create({ data: { ...jobData, userId: owner.id } });
  const otherJob = await db.jobDescription.create({ data: { ...jobData, userId: other.id } });
  const values = { resumeId: resume.id, jobId: job.id, jobSource: "private" };
  const compare = (body, cookie = owner.cookie) => request("/compare", { method: "POST", cookie, body });

  assert.equal((await compare(values, null)).status, 401);
  assert.equal((await compare({ ...values, resumeId: otherResume.id })).status, 404);
  assert.equal((await compare({ ...values, jobId: otherJob.id })).status, 404);
  assert.equal((await compare({ ...values, jobSource: "sample" })).status, 404);
  assert.equal((await compare(values, other.cookie)).status, 404);
  assert.equal((await compare({ ...values, resumeId: "invalid" })).status, 400);
  assert.equal((await request("/compare", {
    method: "POST", body: values, cookie: owner.cookie, requestOrigin: "https://other.example.test",
  })).status, 403);
  const absent = await compare(values);
  assert.equal(absent.status, 422);
  assert.match((await absent.json()).message, /analyze it or add profile entries/);

  await db.resumeAnalysis.create({
    data: {
      resumeId: resume.id,
      extraction: {
        ...emptyExtraction(),
        skills: ["JS", "Git", "SQL", "React"].map((name) => ({
          name, details: null, sourceExcerpt: resume.extractedText,
        })),
      },
    },
  });
  const first = await compare(values);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "private, no-store");
  const before = await first.json();
  assert.equal(before.score, 69);
  assert.equal(before.components.required.requirements[0].evidence[0].sourceExcerpt, resume.extractedText);

  const analysisPath = `/resumes/${resume.id}/analysis`;
  const analysis = await (await request(analysisPath, { cookie: owner.cookie })).json();
  const updated = await request(analysisPath, {
    method: "PATCH", cookie: owner.cookie,
    body: {
      editVersion: analysis.editVersion,
      edits: {
        ...analysis.edits,
        skills: {
          entries: [{ id: randomUUID(), name: "Testing", details: "Candidate coursework" }],
          hidden: [analysis.profile.skills.find(({ name }) => name === "JS").id],
        },
      },
    },
  });
  assert.equal(updated.status, 200);
  const after = await (await compare(values)).json();
  assert.equal(after.score, 69);
  assert.equal(after.components.required.requirements[0].status, "unevidenced");
  assert.equal(after.components.required.requirements[3].evidence[0].origin, "candidate");

  const corrected = await request(analysisPath, { cookie: owner.cookie }).then((response) => response.json());
  assert.equal((await request(analysisPath, {
    method: "PATCH", cookie: owner.cookie,
    body: {
      editVersion: corrected.editVersion,
      edits: { ...corrected.edits, skills: { ...corrected.edits.skills, hidden: [] } },
    },
  })).status, 200);
  const improved = await (await compare(values)).json();
  assert.equal(improved.score, 89);

  await seedJobCatalog(db);
  const sample = await db.catalogJob.findFirstOrThrow({ where: { title: "Junior Developer" } });
  const sampleResult = await compare({ ...values, jobId: sample.id, jobSource: "sample" });
  assert.equal(sampleResult.status, 200);
  assert.equal((await sampleResult.json()).job.source, "sample");
});
