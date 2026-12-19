import { canonicalSkill, skillRequirements } from "../matching/skills.js";

type ReviewedSkill = { name: string; excerpt: string | null };
type Target = { title: string; requiredSkills: string[]; preferredSkills: string[] };

export function progression(reviewed: ReviewedSkill[], target: Target, now = new Date()) {
  const evidence = new Map(reviewed.map((skill) => [canonicalSkill(skill.name), skill]));
  const requirements = skillRequirements(target.requiredSkills, target.preferredSkills);
  const required = new Map(requirements.required.map((skill) => [canonicalSkill(skill), skill]));
  const preferred = requirements.preferred.map((skill) => [canonicalSkill(skill), skill] as const);
  const covered = [...required].flatMap(([id, requirement]) => {
    const skill = evidence.get(id);
    return skill ? [{ requirement, ...skill }] : [];
  });
  const skillsToAdd = [...required, ...preferred].filter(([id]) => !evidence.has(id))
    .slice(0, 12).map(([id, skill]) => ({ skill, priority: required.has(id) ? "required" : "preferred" }));
  const currentLevel = evidence.size === 0 || required.size === 0 || covered.length === 0
    ? "Insufficient evidence"
    : covered.length === required.size ? "All listed required skills evidenced" : "Some listed required skills evidenced";
  return {
    currentLevel, nextRole: target.title, covered, skillsToAdd,
    milestones: skillsToAdd.slice(0, 3).map(({ skill }, index) => {
      const week = index + 1;
      const due = new Date(now);
      due.setUTCDate(due.getUTCDate() + week * 7);
      return {
        week, skill, date: due.toISOString().slice(0, 10),
        task: `Practice ${skill} with a small, role-relevant task and document what you actually did.`,
      };
    }),
  };
}
