import { expect, test } from "vitest";
import { quantifiedBullet } from "../src/app/resume-editor/quantification";

test("preserves only the candidate's wording and exact typed figure", () => {
  expect(quantifiedBullet("Improved the reporting flow", "02.50", "percent"))
    .toBe("Improved the reporting flow (02.50% measured improvement).");
  expect(quantifiedBullet("Supported the team", "7", "team")).toBe("Supported the team (7 people on the team).");
});

test("requires a supplied number and rejects ranges, expressions, and exponents", () => {
  for (const figure of ["", "3–5", "2+3", "1e3", "-1", "about 3"]) {
    expect(quantifiedBullet("Updated reports", figure, "hours")).toBeNull();
  }
  expect(quantifiedBullet("", "5", "hours")).toBeNull();
});
