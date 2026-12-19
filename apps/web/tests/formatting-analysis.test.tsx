import { expect, test } from "vitest";
import { analyzeFormatting } from "../src/app/resumes/formatting-analysis";

test("reports table, column, reading order and long-line signals by extracted line", () => {
  const result = analyzeFormatting([
    "Skills", "Projects", "Name | Work", "Left    Right", "Skills:", "A".repeat(121),
  ].join("\n"));
  expect(result.map(({ lines }) => lines)).toEqual([[3], [4], [1, 5], [6]]);
});

test("keeps ordinary sentences free of formatting signals", () => {
  expect(analyzeFormatting("Skills\nJavaScript and SQL\nProjects\nA team project").every(({ lines }) => !lines.length)).toBe(true);
});
