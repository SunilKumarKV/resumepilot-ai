import assert from "node:assert/strict";
import { test } from "node:test";
import { checkReadability } from "../dist/resumes/readability.js";

test("detects recognized standalone heading variants with case, whitespace and punctuation differences", () => {
  const { headings } = checkReadability(" ACADEMIC BACKGROUND :\r\nTechnical  Skills\nPersonal Projects:\fInternship Experience");
  assert.deepEqual(headings.filter(({ detected }) => detected).map(({ id }) => id),
    ["education", "skills", "projects", "experience"]);
});

test("ignores heading words in prose and reports missing contacts", () => {
  const checks = checkReadability("Projects helped me develop technical skills.\nI completed my education and internships.\n2022–2025");
  assert.ok(checks.headings.every(({ detected }) => !detected));
  assert.equal(checks.emailDetected, false);
  assert.equal(checks.phoneDetected, false);
  assert.equal(checks.extractionReviewNeeded, false);
});

test("recognizes common Indian and international phones and only returns presence", () => {
  for (const phone of [
    "9876543210", "98765 43210", "09876543210", "080-2345-6789", "+91 98765 43210",
    "(415) 555-0132", "+1 (415) 555-0132", "+44 20 7946 0958", "0044 20 7946 0958",
  ]) {
    const checks = checkReadability(`Contact: candidate+jobs@example.test | ${phone}`);
    assert.equal(checks.phoneDetected, true, phone);
    assert.equal(checks.emailDetected, true);
    assert.ok(!JSON.stringify(checks).includes(phone));
    assert.ok(!JSON.stringify(checks).includes("candidate+jobs@example.test"));
  }
});

test("repeated replacement characters flag a review, including across lines", () => {
  assert.equal(checkReadability("Proj\uFFFDcts").extractionReviewNeeded, false);
  assert.equal(checkReadability("Proj\uFFFDcts\nTimet\uFFFDble").extractionReviewNeeded, true);
});

test("handles a long extracted line without interpreting it as contact information", () => {
  const checks = checkReadability("a".repeat(250_000));
  assert.equal(checks.emailDetected, false);
  assert.equal(checks.phoneDetected, false);
});
