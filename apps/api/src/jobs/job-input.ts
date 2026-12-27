import { z } from "zod";

const text = z.string().refine((value) => !value.includes("\0"), "Remove unsupported characters.");

const optionalText = (length: number) => text.trim().max(length).nullable()
  .transform((value) => value || null);
const skills = z.array(text.trim().min(1, "Enter a skill or remove the blank line.")
  .max(80, "Use at most 80 characters per skill.")).max(40, "Enter at most 40 skills per list.");

const minimumExperienceYears = z.number().min(0, "Enter zero or more years.")
  .max(50, "Enter at most 50 years.").nullable();

export const stripJobControls = (value: string) => value.replace(/[^\S\r\n\t]/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, (char) => /[\r\n\t]/.test(char) ? char : "");

const jobFields = z.strictObject({
  title: text.trim().min(1, "Enter a job title.").max(120, "Use at most 120 characters."),
  description: z.string().max(20_000, "Use at most 20,000 characters.").transform(stripJobControls)
    .refine((text) => text.trim().length > 0, "Paste or enter a job description."),
  company: optionalText(120).default(null),
  location: optionalText(120).default(null),
  requiredSkills: skills.default([]),
  preferredSkills: skills.default([]),
  minimumExperienceYears: minimumExperienceYears.default(null),
  experienceNote: optionalText(240).default(null),
});

function uniqueSkills(skills: string[], excluded = new Set<string>()): string[] {
  const seen = new Set(excluded);
  return skills.filter((skill) => {
    const key = skill.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeJob<T extends z.infer<typeof jobFields>>(job: T) {
  const requiredSkills = uniqueSkills(job.requiredSkills);
  const requiredKeys = new Set(requiredSkills.map((skill) => skill.toLowerCase()));
  return { ...job, requiredSkills, preferredSkills: uniqueSkills(job.preferredSkills, requiredKeys) };
}

const reviewedText = text.trim().max(2000);
export const jobInput = jobFields.transform(normalizeJob);

export const privateJobInput = jobFields.extend({
  importedFromUrl: z.literal(true).optional(),
  originalUrl: z.url({ protocol: /^https?$/ }).max(2048).refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }).nullable().optional(),
  requirements: z.strictObject({
    education: reviewedText, responsibilities: reviewedText, industry: reviewedText, keywords: reviewedText, experience: reviewedText,
  }).optional(),
}).transform(normalizeJob);

const date = z.iso.date().transform((day) => new Date(`${day}T00:00:00Z`)).nullable().optional();
const applicationUrl = z.string().trim().max(2048).pipe(z.url({
  protocol: /^https?$/,
})).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password && !/\p{Cc}/u.test(value);
}, "Use an HTTP or HTTPS application URL without credentials.");

export const campusJobInput = jobFields.extend({
  workMode: optionalText(80).optional(),
  employmentType: optionalText(80).optional(),
  applicationUrl: applicationUrl.nullable().optional(),
  postingDate: date,
  closingDate: date,
}).refine(({ postingDate, closingDate }) => !postingDate || !closingDate || postingDate <= closingDate,
  { path: ["closingDate"], message: "Closing date must be on or after the posting date." })
  .transform(normalizeJob);
