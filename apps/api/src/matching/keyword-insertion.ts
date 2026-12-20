import { normalizeEvidence, prepareResume } from "../analysis/schema.js";
import type { EditorContent } from "../documents/document-input.js";
import { canonicalSkill, phraseBoundary, skillRequirements } from "./skills.js";

type Proposal = { keyword: string; question: string } | { keyword: string; index: number; original: string; suggested: string };

export function keywordInsertion(content: EditorContent, keywords: string[]) {
  const skills = content.sections.skills;
  return skillRequirements(keywords, []).required.slice(0, 40).flatMap<Proposal>((keyword) => {
    const exact = normalizeEvidence(keyword).toLowerCase();
    const pattern = phraseBoundary(exact);
    if (Object.values(content.sections).flat().some(({ name, details, bullets }) =>
      [name, details ?? "", ...bullets].some((value) => pattern.test(normalizeEvidence(value).toLowerCase())))) return [];
    const index = skills.findIndex(({ name }) => canonicalSkill(name) === canonicalSkill(keyword));
    if (index < 0 || keyword.length > 120 || prepareResume(keyword) !== keyword) {
      return [{ keyword, question: `Have you used ${keyword}? If so, where did you use it and what did you do?` }];
    }
    return [{ keyword, index, original: skills[index].name, suggested: keyword }];
  });
}
