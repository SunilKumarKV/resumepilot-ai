import { createHash } from "node:crypto";
import { z } from "zod";

export const sections = ["skills", "education", "projects", "internships", "workExperience", "certifications"] as const;
type Section = typeof sections[number];

function bySection<T>(value: (section: Section) => T): Record<Section, T> {
  return Object.fromEntries(sections.map((section) => [section, value(section)])) as Record<Section, T>;
}

const facts = {
  name: z.string().trim().min(1).max(120),
  details: z.string().trim().min(1).max(180).nullable(),
};
const extractedEntry = z.strictObject({
  ...facts,
  sourceExcerpt: z.string().trim().min(1).max(300),
});
export const extractionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ...bySection(() => z.array(extractedEntry).max(24)),
});
export type Extraction = z.infer<typeof extractionSchema>;
type ExtractedEntry = z.infer<typeof extractedEntry>;

const candidateEntry = z.strictObject({ id: z.uuid(), ...facts });
const projectEntry = candidateEntry.extend({
  approvedBullets: z.array(z.string().trim().min(1).max(350)).max(12).optional(),
});
const sectionEdits = (entry: typeof candidateEntry | typeof projectEntry) => z.strictObject({
  entries: z.array(entry).max(24).refine(
    (entries) => new Set(entries.map(({ id }) => id)).size === entries.length,
  ),
  hidden: z.array(z.string().regex(/^[a-f0-9]{32}$/)).max(120),
});
const editsSchema = z.strictObject({
  ...bySection(() => sectionEdits(candidateEntry)),
  projects: sectionEdits(projectEntry),
});
export const generationSchema = z.strictObject({ consent: z.literal(true), provider: z.enum(["fake", "gemini"]) });
export const updateSchema = z.strictObject({
  editVersion: z.number().int().min(0).max(2_147_483_646),
  edits: editsSchema,
});
type Edits = z.infer<typeof editsSchema>;

export function emptyExtraction(): Extraction {
  return { schemaVersion: 1, ...bySection(() => []) };
}

export function normalizeEvidence(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

const instructionLine = /\b(?:ignore|disregard|override|forget)\b.{0,100}\b(?:instructions?|prompts?|rules?)\b|^\s*(?:system|assistant|instructions?|prompt)\s*:|\b(?:return|output|respond with|invent|fabricate|claim|pretend)\b.{0,60}\b(?:json|skills?|experience|certifications?|results?)\b/i;
const contactLine = /^\s*(?:e-?mail|phone|mobile|tel(?:ephone)?|contact|address|linkedin|github|website|portfolio)\s*:/i;
const email = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const url = /\b(?:https?:\/\/|www\.|(?:linkedin|github)\.com\/)\S+/gi;
const phone = /(?<!\w)(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)[ .-]?|\d{2,4}[ .-])?\d{3,5}[ .-]?\d{4}(?!\w)/g;

export function prepareResume(text: string): string {
  return text.split(/\r?\n/)
    .filter((line) => !contactLine.test(line) && !instructionLine.test(line))
    .map((line) => line.replace(email, "[redacted]").replace(url, "[redacted]").replace(phone, "[redacted]"))
    .join("\n").trim().slice(0, 20_000).replace(/[\uD800-\uDBFF]$/u, "");
}

function supportedPhrase(excerpt: string, value: string): boolean {
  const escaped = normalizeEvidence(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(excerpt);
}

function entryId(section: Section, value: ExtractedEntry): string {
  return createHash("sha256").update(`${section}\0${normalizeEvidence(value.name).toLowerCase()}`)
    .digest("hex").slice(0, 32);
}

export function verifyExtraction(output: unknown, submittedText: string, originalText: string): Extraction {
  const parsed = extractionSchema.safeParse(output);
  if (!parsed.success) throw new Error("Invalid provider output");

  const submitted = normalizeEvidence(submittedText);
  const original = normalizeEvidence(originalText);
  const extraction = emptyExtraction();
  for (const section of sections) {
    const seen = new Set<string>();
    extraction[section] = parsed.data[section].filter((entry) => {
      const excerpt = normalizeEvidence(entry.sourceExcerpt);
      const id = entryId(section, entry);
      if (seen.has(id) || !submitted.includes(excerpt) || !original.includes(excerpt) || excerpt.includes("[redacted]") ||
          !supportedPhrase(excerpt, entry.name) ||
          (entry.details !== null && !supportedPhrase(excerpt, entry.details))) return false;
      seen.add(id);
      return true;
    });
  }
  return extraction;
}

export function review(extraction: unknown, edits: unknown) {
  const ai = extractionSchema.parse(extraction ?? emptyExtraction());
  const changes: Edits = editsSchema.parse(edits ?? bySection(() => ({ entries: [], hidden: [] })));
  const profile = bySection((section) => {
    const { entries, hidden } = changes[section];
    const extracted = ai[section].map((entry) => ({ ...entry, id: entryId(section, entry), origin: "ai" as const }))
      .filter(({ id }) => !hidden.includes(id));
    return [...extracted, ...entries.map((entry) => ({ ...entry, origin: "candidate" as const }))];
  });
  return { schemaVersion: ai.schemaVersion, profile, edits: changes };
}

export type EffectiveProfile = ReturnType<typeof review>["profile"];
export type ProfileEntry = EffectiveProfile["skills"][number];
