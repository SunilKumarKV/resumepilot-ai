import { z } from "zod";
import { comparisonInput } from "../matching/comparison.js";
import { redactDetectedPhones } from "../resumes/readability.js";
import { normalizeEvidence, prepareResume } from "./schema.js";

export const practiceInput = comparisonInput.extend({
  projectIds: z.array(z.union([z.uuid(), z.string().regex(/^[a-f0-9]{32}$/)])).max(2)
    .refine((ids) => new Set(ids).size === ids.length),
  provider: z.enum(["fake", "gemini"]),
});

export type PracticeFact = {
  kind: "role" | "required" | "preferred" | "experience" | "project";
  label: string;
  details?: string;
};

export function practiceText(value: string) {
  return normalizeEvidence(prepareResume(redactDetectedPhones(value.normalize("NFKC").replace(/\p{Zs}/gu, " "))));
}

const prompts = {
  fundamentals: {
    source: "job",
    question: "What fundamental concept would you explain to someone preparing for this topic?",
    points: ["Define a relevant concept in your own words.", "Use a real example or clearly describe a hypothetical example."],
  },
  application: {
    source: "job",
    question: "How would you approach a small task related to this topic?",
    points: ["Clarify what success would look like.", "Describe your first steps and how you would check the result."],
  },
  decision: {
    source: "project",
    question: "What decision did you make or influence in this project, and what led to it?",
    points: ["Explain your own contribution and the alternatives you considered.", "Describe a trade-off and what you would revisit."],
  },
  verification: {
    source: "either",
    question: "How would you check that your work meets the intended goal?",
    points: ["Describe a typical case and an edge case.", "Explain what you actually checked, or what you would check if you are proposing a plan."],
  },
  reflection: {
    source: "project",
    question: "Tell me about a challenge you encountered in this project. How did you handle it?",
    points: ["Describe the situation and your own actions.", "Share what you learned and mention outcomes you can verify."],
  },
  troubleshooting: {
    source: "job",
    question: "How would you investigate an unexpected result in a task related to this topic?",
    points: ["Reproduce the issue and narrow down possible causes.", "Explain how you would verify a fix and communicate what you found."],
  },
  behavioral: {
    source: "job",
    question: "Describe a real example of learning something relevant to this role. How did you put it into practice?",
    points: ["Explain what you needed to learn and how you approached it.", "Describe what you applied and what you would do differently."],
  },
} as const;

type Template = keyof typeof prompts;
const templates = Object.keys(prompts) as Template[];
const recipe = z.strictObject({ template: z.enum(templates), source: z.number().int().min(0) });
const outputSchema = z.strictObject({ questions: z.array(recipe).length(5) });
type Recipe = z.infer<typeof recipe>;

function eligible(template: Template, fact: PracticeFact) {
  const source = prompts[template].source;
  return source === "either" || (source === "project") === (fact.kind === "project");
}

export function practiceTemplates(facts: PracticeFact[]): Template[] {
  return facts.some(({ kind }) => kind === "project")
    ? ["fundamentals", "application", "decision", "verification", "reflection"]
    : ["fundamentals", "application", "verification", "troubleshooting", "behavioral"];
}

export function geminiPracticeRequest(facts: PracticeFact[]) {
  const limits = { role: 1, required: 4, preferred: 2, experience: 1, project: 2 };
  const indexedFacts = facts.flatMap((fact, source) =>
    limits[fact.kind]-- > 0 ? [{ ...fact, source: String(source) }] : [],
  );
  const templates = practiceTemplates(facts);
  const choices = templates.map((template) => [
    template, indexedFacts.filter((fact) => eligible(template, fact)).map(({ source }) => source),
  ] as const);
  const responseSchema = {
    type: "OBJECT",
    properties: Object.fromEntries(choices.map(([template, sources]) => [template, { type: "STRING", enum: sources }])),
    required: templates,
  };
  const responseValidator = z.strictObject(Object.fromEntries(
    choices.map(([template, sources]) => [template, z.enum(sources)]),
  ));
  return {
    indexedFacts,
    responseSchema,
    recipes(output: unknown) {
      const selection = responseValidator.parse(output);
      return { questions: templates.map((template) => ({ template, source: Number(selection[template]) })) };
    },
  };
}

export function fakePractice(facts: PracticeFact[]) {
  return { questions: practiceTemplates(facts).map((template, index): Recipe => {
    const choices = facts.flatMap((fact, source) => eligible(template, fact) ? [source] : []);
    const skills = choices.filter((source) => facts[source].kind === "required" || facts[source].kind === "preferred");
    const pool = (template === "fundamentals" || template === "application") && skills.length ? skills : choices;
    const position = template === "reflection" ? 1 : template === "behavioral" ? 0 : index;
    return { template, source: pool[position % pool.length] };
  }) };
}

export function reviewPractice(output: unknown, facts: PracticeFact[]) {
  const { questions } = outputSchema.parse(output);
  const expected = practiceTemplates(facts);
  const seen = new Set<Template>();
  return questions.map(({ template, source }) => {
    const fact = facts[source];
    if (!fact || !expected.includes(template) || seen.has(template) || !eligible(template, fact)) {
      throw new Error("Unverified practice recipe");
    }
    seen.add(template);
    const { question, points } = prompts[template];
    return { question, points, source: { kind: fact.kind, label: fact.label } };
  });
}
