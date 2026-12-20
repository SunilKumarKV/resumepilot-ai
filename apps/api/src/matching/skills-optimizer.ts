import type { EditorContent } from "../documents/document-input.js";
import { canonicalSkill, skillRequirements } from "./skills.js";

type Skill = EditorContent["sections"]["skills"][number];
type Group = "required" | "preferred" | "other";

export function optimizeSkills(skills: Skill[], job: { requiredSkills: string[]; preferredSkills: string[] }) {
  const requirements = skillRequirements(job.requiredSkills, job.preferredSkills);
  const groups = new Map<string, Group>([
    ...requirements.required.map((name) => [canonicalSkill(name), "required"] as const),
    ...requirements.preferred.map((name) => [canonicalSkill(name), "preferred"] as const),
  ]);
  const unique = new Map<string, Skill>();
  for (const skill of skills) {
    const key = canonicalSkill(skill.name);
    const first = unique.get(key);
    if (!first) {
      unique.set(key, { ...skill, bullets: [...skill.bullets] });
      continue;
    }
    const details = first.details ?? skill.details;
    const extra = skill.details && skill.details !== details ? [skill.details] : [];
    const bullets = [...new Set([...first.bullets, ...extra, ...skill.bullets])];
    // A snapshot limits each entry to 12 bullets. Keep additional evidence on its original entry if it won't fit.
    if (bullets.length > 12) {
      unique.set(`${key}\0${unique.size}`, { ...skill, bullets: [...skill.bullets] });
      continue;
    }
    unique.set(key, { ...first, details, bullets });
  }
  const result: { group: Group; skills: Skill[] }[] = [
    { group: "required", skills: [] }, { group: "preferred", skills: [] }, { group: "other", skills: [] },
  ];
  for (const skill of unique.values()) {
    const group = groups.get(canonicalSkill(skill.name)) ?? "other";
    result.find((item) => item.group === group)?.skills.push(skill);
  }
  return result;
}
