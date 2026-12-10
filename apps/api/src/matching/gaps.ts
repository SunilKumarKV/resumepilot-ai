import type { scoreMatch } from "./score.js";

type ScoredMatch = ReturnType<typeof scoreMatch>;
type Gap = { requirement: string; reason: string; nextStep: string };
export type GapGroup = { category: "required" | "experience" | "preferred"; items: Gap[] };

export function explainGaps(match: ScoredMatch): GapGroup[] {
  const { required, experience, preferred } = match.components;
  const requiredItems = required.requirements.flatMap((item) => item.status === "unevidenced" ? [{
    requirement: item.name,
    reason: item.reason,
    nextStep: `Document a completed project where you used ${item.name}, or build a small practice project and document what you actually did.`,
  }] : []);
  const preferredItems = preferred.requirements.flatMap((item) => item.status === "unevidenced" ? [{
    requirement: item.name,
    reason: item.reason,
    nextStep: `Try a small exercise using ${item.name} and describe it once completed.`,
  }] : []);
  const experienceItems: Gap[] = [];

  if (experience.status === "not_evidenced" || experience.status === "partial") {
    experienceItems.push({
      requirement: `Minimum ${experience.minimumYears} ${experience.minimumYears === 1 ? "year" : "years"} of relevant experience`,
      reason: experience.status === "not_evidenced"
        ? "The reviewed resume has no qualifying dated work or internship entry."
        : `The reviewed resume documents ${experience.evidencedMonths} relevant ${experience.evidencedMonths === 1 ? "month" : "months"}, below the stated minimum.`,
      nextStep: experience.status === "not_evidenced"
        ? "If you have completed relevant work or an internship, add its actual start and end months and the skills you used."
        : "Include any completed relevant work that is missing from the resume, using its actual dates.",
    });
  }

  const groups: GapGroup[] = [
    { category: "required", items: requiredItems },
    { category: "experience", items: experienceItems },
    { category: "preferred", items: preferredItems },
  ];
  return groups.filter(({ items }) => items.length > 0);
}
