import assert from "node:assert/strict";
import test from "node:test";
import { reviewGroundedInterview } from "../dist/analysis/grounded-interview.js";
import { practiceText } from "../dist/analysis/interview-practice.js";

test("drops invented skills and invalid references while inserting only reviewed labels", () => {
  const valid = { job: 0, resume: -1, kind: "technical", question: "How would you use [JOB]?", tip: "Describe a real example." };
  const questions = reviewGroundedInterview({ questions: [
    { ...valid, question: "How would you use [JOB] with Kubernetes?" },
    { ...valid, resume: 1 },
    valid,
  ] }, [{ kind: "required", label: "SQL" }], []);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].question, "How would you use SQL?");
  assert.equal(questions[0].resumeEvidence, null);
  assert.throws(() => reviewGroundedInterview({ questions: [] }, [], []));
});

test("redacts email and phone from available evidence before provider calls", () => {
  const fact = practiceText("SQL reports for the project. team@work.example or +1 (415) 555-2671");
  assert.match(fact, /SQL reports/);
  assert.doesNotMatch(fact, /team@|555-2671/);
});
