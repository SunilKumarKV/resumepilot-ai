import { z } from "zod";
import { groundedWording } from "../analysis/grounded-interview.js";
import { canonicalSkill } from "../matching/skills.js";

import { officialSkillDocumentation } from "./learning-resources.js";

export function learningResource(skill: string) {
  const key = canonicalSkill(skill);
  return Object.hasOwn(officialSkillDocumentation, key) ? officialSkillDocumentation[key] : null;
}

export const learningResponseSchema = {
  type: "OBJECT", required: ["plans"], properties: { plans: { type: "ARRAY", items: {
    type: "OBJECT", required: ["source", "steps"], properties: { source: { type: "INTEGER" },
      steps: { type: "ARRAY", items: { type: "STRING" } } },
  } } },
};

const response = z.strictObject({ plans: z.array(z.strictObject({
  source: z.number().int().nonnegative(),
  steps: z.array(z.string().trim().min(8).max(150)).length(3),
})).min(1).max(5) });

export function reviewLearningPlans(output: unknown, skills: string[]) {
  const { plans } = response.parse(output);
  const bySource = new Map<number, string[]>();
  for (const { source, steps } of plans) {
    if (!skills[source] || bySource.has(source) || new Set(steps).size !== 3 ||
      steps.some((step) => !groundedWording(step, ["[SKILL]"])) || !steps.some((step) => step.includes("[SKILL]"))) {
      throw new Error("Unsupported learning plan");
    }
    bySource.set(source, steps.map((step) => step.replaceAll("[SKILL]", skills[source])));
  }
  if (bySource.size !== skills.length) throw new Error("Incomplete learning plans");
  return skills.map((_, index) => bySource.get(index)!);
}
