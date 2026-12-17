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

const order = z.array(z.enum(sections)).max(sections.length).refine((value) => new Set(value).size === value.length);
const settings = z.strictObject({
  template: z.enum(["classic", "modern"]).default("classic"),
  typography: z.enum(["compact", "standard", "large"]).default("standard"),
  accent: z.enum(["ink", "teal", "navy"]).default("ink"),
});
const entry = z.strictObject({ name: clean(120), details: z.string().trim().max(180).nullable().transform((value) => value || null),
  bullets: z.array(z.string().trim().max(350)).max(12).transform((lines) => lines.filter(Boolean)) });
export const editorContent = z.strictObject({
  title: clean(120),
  summary: z.string().trim().max(500).default(""),
  order: order.default(() => [...sections]),
  settings: settings.default({ template: "classic", typography: "standard", accent: "ink" }),
  sections: z.strictObject(Object.fromEntries(sections.map((section) => [section, z.array(entry).max(24)])) as Record<typeof sections[number], z.ZodArray<typeof entry>>),
});
export type EditorContent = z.infer<typeof editorContent>;
const revision = z.number().int().min(0).max(2_147_483_646);
export const publishInput = z.strictObject({ revision });
export const editorUpdate = editorContent.extend({ revision }).refine((content) =>
  sections.every((section) => content.order.includes(section) || !content.sections[section].length),
  "Remove the entries in a section before omitting it from the resume.");
export const newDraftInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("blank") }),
  z.strictObject({ action: z.literal("import"), sourceId: z.uuid() }),
  z.strictObject({ action: z.literal("duplicate"), sourceId: z.uuid() }),
]);
export const sectionNames = { skills: "Skills", education: "Education", projects: "Projects", internships: "Internships", workExperience: "Work Experience", certifications: "Certifications" };

export function editorText(content: EditorContent) {
  return [content.title, ...(content.summary ? ["Summary", content.summary] : []), ...content.order.filter((section) => content.sections[section].length).map((section) =>
    [sectionNames[section], ...content.sections[section].flatMap(({ name, details, bullets }) => [
      name, ...(details ? [details] : []), ...bullets.map((bullet) => `• ${bullet}`),
    ])].join("\n"),
  )].join("\n\n");
}


export const editorMetadata = { editorSnapshot: true, editorDraft: true, builderDraft: true, sourceResumeId: true, tailoring: true } as const;

export function isSavedVersion(resume: { editorSnapshot: unknown; editorDraft: unknown; sourceResumeId: string | null; tailoring: unknown }) {
  return Boolean(resume.editorSnapshot || (resume.sourceResumeId && resume.editorDraft && !resume.tailoring));
}
