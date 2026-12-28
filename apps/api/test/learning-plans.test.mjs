import assert from "node:assert/strict";
import test from "node:test";
import { learningResource, reviewLearningPlans } from "../dist/career/learning-plans.js";

test("learning steps must cite a listed skill and may not supply links or new technologies", () => {
  const plan = { source: 0, steps: ["Read about [SKILL].", "Build a small example.", "Test the result."] };
  assert.deepEqual(reviewLearningPlans({ plans: [plan] }, ["SQL"]), [
    ["Read about SQL.", "Build a small example.", "Test the result."],
  ]);
  for (const invalid of [
    { ...plan, source: 1 },
    { ...plan, steps: ["Read about [SKILL].", "Build with Kubernetes.", "Test the result."] },
    { ...plan, steps: ["Read about [SKILL].", "Try https://example.test.", "Test the result."] },
  ]) assert.throws(() => reviewLearningPlans({ plans: [invalid] }, ["SQL"]));
  assert.equal(learningResource("JS"), "https://developer.mozilla.org/en-US/docs/Web/JavaScript");
  assert.equal(learningResource("unknown"), null);
});
