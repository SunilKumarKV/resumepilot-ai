import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { editorialOptions, resumeQuality, selectEditorial } from "../dist/analysis/resume-quality.js";
import { evaluateComparison } from "../dist/matching/comparison.js";
import { reviewedEvidence } from "../dist/matching/reviewed-evidence.js";

const entry = (name, details = null) => ({ id: randomUUID(), name, details, origin: "candidate" });
const profile = (sections = {}) => ({
  education: [], skills: [], projects: [], internships: [], workExperience: [], certifications: [], ...sections,
});
const job = {
  title: "Junior Developer", minimumExperienceYears: null, requiredSkills: ["JavaScript", "Git"], preferredSkills: [],
};
const selection = { jobId: "job", jobSource: "private" };
const resume = { id: "resume", fileName: "Synthetic resume.pdf" };

test("quality counts academic project and internship evidence and withholds low-coverage scores", () => {
  const fresher = profile({
    skills: [entry("JS")], education: [entry("Bachelor degree")],
    projects: [entry("Academic project", "Built an admin dashboard using JavaScript")],
    internships: [entry("Campus internship", "Tested checkout flows with synthetic data")],
  });
  const quality = resumeQuality("Synthetic candidate", fresher);
  assert.equal(quality.score, 100);
  assert.equal(quality.coverage, 100);
  const partial = resumeQuality("Skills\nJavaScript", profile({ skills: [entry("JS")] }));
  assert.equal(partial.score, null);
  const headingsOnly = resumeQuality(
    "Education\nBachelor degree in computer science at the synthetic university\nSkills\nJavaScript and structured query language\nProjects\nCampus timetable application for students", profile(),
  );
  assert.equal(headingsOnly.coverage, 30);
  assert.equal(headingsOnly.score, null);
});

test("editorial options preserve facts, request verifiable outcomes and reject unsupported IDs", () => {
  const source = "I built a campus timetable app using JS.";
  const data = profile({
    projects: [entry("Project", source), entry("Contact detail", "Email: synthetic@example.test")],
  });
  const options = editorialOptions("Summary\nI built frontend projects using JS.", data);
  assert.ok(options.some(({ kind }) => kind === "Professional summary"));
  assert.ok(options.some(({ original, suggestion }) => original === source && suggestion === "Built a campus timetable app using JS."));
  assert.ok(options.some(({ suggestion }) => suggestion.includes("What outcome can you verify?")));
  assert.ok(!JSON.stringify(options).includes("example.test"));
  assert.throws(() => selectEditorial({ ids: ["invented"] }, options));
  assert.equal(selectEditorial({ ids: [options[0].id, options[0].id] }, options).length, 1);
});

test("reviewed education handles explicit equivalency and keyword aliases without changing score v1", () => {
  const candidate = profile({
    education: [entry("B.Tech", "Computer Science")],
    skills: [entry("JS")],
    internships: [entry("Junior Developer", "JS; Jan 2024 to Dec 2024")],
  });
  const notes = {
    education: "Bachelor degree in Computer Science\nMaster degree\nMaster degree or equivalent experience\nMaster degree or 1 year of relevant experience",
    keywords: "JS, JavaScript, Java, SQL, JS",
  };
  const evidence = reviewedEvidence(candidate, job, notes);
  assert.deepEqual(evidence.education.map(({ status }) => status), ["evidenced", "unevidenced", "ambiguous", "evidenced"]);
  assert.match(evidence.education[3].excerpts[0], /Jan 2024/);
  assert.deepEqual(evidence.keywords.map(({ name, status }) => [name, status]),
    [["JS", "evidenced"], ["Java", "unevidenced"], ["SQL", "unevidenced"]]);
  const legacy = evaluateComparison(resume, selection, job, candidate);
  const reviewed = evaluateComparison(resume, selection, { ...job, requirements: notes }, candidate);
  assert.equal(legacy.scoringVersion, "1.0.0");
  assert.equal(legacy.score, 50);
  assert.equal(reviewed.score, legacy.score);
  assert.deepEqual(reviewed.components, legacy.components);
  assert.equal(legacy.reviewedEvidence, undefined);
});
