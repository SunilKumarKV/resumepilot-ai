import { z } from "zod";

const text = z.string().refine((value) => !value.includes("\0"), "Remove unsupported characters.");

const optionalText = (length: number) => text.trim().max(length).nullable()
  .transform((value) => value || null);
const skills = z.array(text.trim().min(1, "Enter a skill or remove the blank line.")
  .max(80, "Use at most 80 characters per skill.")).max(40, "Enter at most 40 skills per list.");

const minimumExperienceYears = z.number().min(0, "Enter zero or more years.")
  .max(50, "Enter at most 50 years.").nullable();

const jobFields = z.strictObject({
  title: text.trim().min(1, "Enter a job title.").max(120, "Use at most 120 characters."),
  description: text.max(20_000, "Use at most 20,000 characters.")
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

export const jobInput = jobFields.transform((job) => {
  const requiredSkills = uniqueSkills(job.requiredSkills);
  const requiredKeys = new Set(requiredSkills.map((skill) => skill.toLowerCase()));
  return { ...job, requiredSkills, preferredSkills: uniqueSkills(job.preferredSkills, requiredKeys) };
});
