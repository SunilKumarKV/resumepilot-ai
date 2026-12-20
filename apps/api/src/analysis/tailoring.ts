import { unsupportedEvidence } from "./accounted-provider.js";
import { createHash } from "node:crypto";
import { z } from "zod";
import { canonicalSkill } from "../matching/skills.js";
import { redactDetectedPhones } from "../resumes/readability.js";
import type { EffectiveProfile } from "./schema.js";
import { prepareResume } from "./schema.js";

export const tailoringInput = z.strictObject({ jobId: z.uuid(), jobSource: z.enum(["private", "sample", "campus"]) });
export const draftInput = tailoringInput.extend({ consent: z.literal(true), provider: z.enum(["fake", "gemini"]) });
export const saveTailoringInput = tailoringInput.extend({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  suggestions: z.array(z.strictObject({
    kind: z.enum(["summary", "bullet"]),
    factId: z.string().max(80),
    text: z.string().trim().min(1).max(500),
  })).min(1).max(4),
}).refine(({ suggestions }) => suggestions.filter(({ kind }) => kind === "summary").length <= 1 &&
  suggestions.filter(({ kind }) => kind === "bullet").length <= 3 &&
  new Set(suggestions.map(({ kind, factId }) => `${kind}:${factId}`)).size === suggestions.length);

export function tailoringFacts(profile: EffectiveProfile, requiredSkills: string[], preferredSkills: string[]) {
  const priority = new Map([...preferredSkills.map((skill) => [canonicalSkill(skill), 1] as const),
    ...requiredSkills.map((skill) => [canonicalSkill(skill), 2] as const)]);
  return (["skills", "projects", "internships", "workExperience"] as const).flatMap((section) =>
    profile[section].flatMap(({ id, name, details }) => {
      const original = [name, details].filter(Boolean).join(" — ");
      const text = redactDetectedPhones(prepareResume(original));
      return text && !text.includes("[redacted]") ? [{ id: `${section}:${id}`, section, text, priority: priority.get(canonicalSkill(name)) ?? 0 }] : [];
    }),
  ).filter(({ section, priority }) => section !== "skills" || priority > 0)
    .sort((left, right) => right.priority - left.priority)
    .slice(0, 24)
    .map(({ id, section, text }) => ({ id, section, text }));
}

export type TailoringFact = ReturnType<typeof tailoringFacts>[number];
export type TailoringRequest = {
  requirements: { title: string; requiredSkills: string[]; preferredSkills: string[]; minimumExperienceYears: number | null; context?: string };
  facts: TailoringFact[];
};
export function tailoringRevision(input: TailoringRequest, resumeId: string, editVersion: number, extractedAt: Date | null, updatedAt: Date) {
  return createHash("sha256").update(JSON.stringify([input, resumeId, editVersion, extractedAt, updatedAt])).digest("hex");
}

const recipe = z.strictObject({
  summary: z.string().min(1).max(80),
  bullets: z.array(z.string().min(1).max(80)).max(3),
});

export function reviewTailoring(output: unknown, facts: TailoringFact[]) {
  const { summary, bullets } = recipe.parse(output);
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  const summaryFact = byId.get(summary);
  if (!summaryFact || new Set(bullets).size !== bullets.length) throw unsupportedEvidence("Invalid tailoring references");
  return [{
    kind: "summary" as const,
    factId: summaryFact.id,
    original: summaryFact.text,
    text: summaryFact.section === "skills" ? `Relevant skill — ${summaryFact.text}` : `Relevant background — ${summaryFact.text}`,
  }, ...bullets.map((id) => {
    const fact = byId.get(id);
    if (!fact || fact.section === "skills") throw unsupportedEvidence("Invalid tailoring bullet reference");
    return { kind: "bullet" as const, factId: id, original: fact.text, text: `${fact.section === "projects" ? "Project" : fact.section === "internships" ? "Internship" : "Experience"} — ${fact.text}` };
  })];
}
