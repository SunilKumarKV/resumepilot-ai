import { expect, test } from "vitest";
import { actionVerbs, checkWriting } from "../src/app/resumes/writing-quality/checks";

test("detects supported issues at exact positions and honors the spelling ignore list", () => {
  const text = "Summary\nI has worked on various tasks.\n\nProjects\nReport was developed and sucessful.";
  const { findings, summary } = checkWriting(text, []);
  expect(findings.map(({ kind }) => kind)).toEqual(expect.arrayContaining([
    "Spelling", "Grammar", "Weak wording", "Possible passive voice", "Summary",
  ]));
  for (const { excerpt, start, end } of findings) expect(text.slice(start, end)).toBe(excerpt);
  expect(findings.find(({ kind }) => kind === "Spelling")).toMatchObject({ excerpt: "sucessful", line: 5, column: 26 });
  expect(checkWriting(text, [" SUCESSFUL "]).findings.some(({ kind }) => kind === "Spelling")).toBe(false);
  expect(summary).toMatchObject({ specificity: false, relevance: false });
  expect(actionVerbs.Analysis).toContain("Investigated");
});

test("keeps unfamiliar names out of spelling warnings and reports absent summaries", () => {
  expect(checkWriting("Projects\nBuilt QuickBhasha with Kotlin.", [])).toEqual({ findings: [], summary: null });
});
