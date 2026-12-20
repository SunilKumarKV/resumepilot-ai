import { unsupportedEvidence } from "./accounted-provider.js";
import { z } from "zod";

export const factKeys = ["title", "problem", "tools", "contribution", "result", "measurement"] as const;
const text = (max: number) => z.string().trim().min(1).max(max);
export const projectInput = z.strictObject({
  projectId: z.union([z.uuid(), z.string().regex(/^[a-f0-9]{32}$/)]).optional(),
  provider: z.enum(["fake", "gemini"]),
  confirmed: z.literal(true),
  title: text(120),
  problem: text(140),
  tools: text(120),
  contribution: text(160),
  result: text(150),
  measurement: text(120).regex(/\p{N}/u).optional(),
  mode: z.enum(["individual", "team"]),
  teamWork: text(160).optional(),
}).refine(({ mode, teamWork }) => mode !== "team" || Boolean(teamWork), { path: ["teamWork"] });

export type ProjectFacts = Pick<z.infer<typeof projectInput>, typeof factKeys[number]>;
export const templates = ["contribution", "result", "measurement"] as const;
const recipeSchema = z.strictObject({
  template: z.enum(templates),
  facts: z.array(z.enum(factKeys)).min(1).max(3),
});
const recipesSchema = z.strictObject({ bullets: z.array(recipeSchema).min(1).max(3) });
type Recipe = z.infer<typeof recipeSchema>;

export function needsContributionDetail(contribution: string): boolean {
  const words = contribution.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length < 3 ||
    /^(?:i\s+)?(?:(?:worked on|helped (?:with|on)|contributed to|completed|built|made|developed|tested)\s+(?:(?:the|a|my|our|this|whole)\s+)*(?:project|work|app|application|system|website)|(?:did|handled)\s+(?:everything|my part))\W*$/iu.test(contribution);
}

export function expectedRecipes(facts: ProjectFacts): Recipe[] {
  const recipes: Recipe[] = [
    { template: "contribution", facts: ["contribution", "tools"] },
    { template: "result", facts: ["problem", "result"] },
  ];
  if (facts.measurement) recipes.push({ template: "measurement", facts: ["measurement"] });
  return recipes;
}

function sentence(value: string): string {
  return `${value.replace(/[.!?]+$/u, "")}.`;
}

export function reviewBullets(output: unknown, facts: ProjectFacts) {
  const { bullets } = recipesSchema.parse(output);
  const expected = expectedRecipes(facts);
  const seen = new Set<string>();
  const wording = {
    contribution: `${sentence(facts.contribution)} Tools: ${sentence(facts.tools)}`,
    result: `Project problem: ${sentence(facts.problem)} Verified result: ${sentence(facts.result)}`,
    measurement: facts.measurement ? `Measured project result: ${sentence(facts.measurement)}` : undefined,
  };

  const drafts = bullets.map((bullet) => {
    const recipe = expected.find(({ template }) => template === bullet.template);
    const text = wording[bullet.template];
    if (!recipe || !text || seen.has(bullet.template) ||
        bullet.facts.length !== recipe.facts.length || !recipe.facts.every((key) => bullet.facts.includes(key))) {
      throw unsupportedEvidence("Unsupported project claims");
    }
    seen.add(bullet.template);
    return { text, facts: recipe.facts.map((key) => ({ key, value: facts[key]! })) };
  });
  if (!seen.has("contribution")) throw new Error("Missing contribution");
  return drafts;
}
