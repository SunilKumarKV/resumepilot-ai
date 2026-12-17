import { z } from "zod";
import { sections } from "../analysis/schema.js";

const clean = (max: number) => z.string().trim().min(1).max(max).refine((value) => !value.includes("\0"));
export const letterInput = z.strictObject({
  resumeId: z.uuid(), consent: z.literal(true), provider: z.enum(["fake", "gemini"]),
  tone: z.enum(["professional", "concise", "warm"]),
  job: z.union([
    z.strictObject({ jobId: z.uuid(), jobSource: z.enum(["private", "sample", "campus"]) }),
    z.strictObject({ title: clean(120), description: clean(4000) }),
  ]),
});
export const letterEdit = z.strictObject({ body: clean(10_000) });

const entry = z.strictObject({ name: clean(120), details: z.string().trim().max(180).nullable().transform((value) => value || null),
  bullets: z.array(z.string().trim().max(350)).max(12).transform((lines) => lines.filter(Boolean)) });
export const editorContent = z.strictObject({
  title: clean(120),
  sections: z.strictObject(Object.fromEntries(sections.map((section) => [section, z.array(entry).max(24)])) as Record<typeof sections[number], z.ZodArray<typeof entry>>),
});
export type EditorContent = z.infer<typeof editorContent>;
export const editorUpdate = editorContent.extend({ revision: z.number().int().min(0).max(2_147_483_646) });
export const sectionNames = { skills: "Skills", education: "Education", projects: "Projects", internships: "Internships", workExperience: "Work Experience", certifications: "Certifications" };

export function editorText(content: EditorContent) {
  return [content.title, ...sections.filter((section) => content.sections[section].length).map((section) =>
    [sectionNames[section], ...content.sections[section].flatMap(({ name, details, bullets }) => [
      name, ...(details ? [details] : []), ...bullets.map((bullet) => `• ${bullet}`),
    ])].join("\n"),
  )].join("\n\n");
}
