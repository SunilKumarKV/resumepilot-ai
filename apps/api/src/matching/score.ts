import type { EffectiveProfile } from "../analysis/schema.js";
import { experienceCoverage } from "./experience.js";
import { relevantPhrases, skillCoverage, skillRequirements } from "./skills.js";

const scoringVersion = "1.0.0";
const weights = { required: 70, preferred: 20, experience: 10 } as const;

type Requirements = {
  title: string;
  requiredSkills: string[];
  preferredSkills: string[];
  minimumExperienceYears: number | null;
};

export function scoreMatch(profile: EffectiveProfile, job: Requirements) {
  const requirements = skillRequirements(job.requiredSkills, job.preferredSkills);
  const required = skillCoverage(requirements.required, profile.skills);
  const preferred = skillCoverage(requirements.preferred, profile.skills);
  const experience = experienceCoverage(
    job.minimumExperienceYears,
    [...profile.workExperience, ...profile.internships],
    relevantPhrases(job.title, requirements.required, requirements.preferred),
  );

  const requiredCoverage = required.total ? required.matched / required.total : null;
  const preferredCoverage = preferred.total ? preferred.matched / preferred.total : null;
  const applicableBaseWeight = (requiredCoverage === null ? 0 : weights.required) +
    (preferredCoverage === null ? 0 : weights.preferred) +
    (experience.coverage === null ? 0 : weights.experience);

  function component(baseWeight: number, coverage: number | null) {
    return {
      baseWeight,
      applicableWeight: coverage === null ? 0 : baseWeight / applicableBaseWeight * 100,
      coverage,
      rawPoints: baseWeight * (coverage ?? 0),
    };
  }

  const components = {
    required: { ...required, ...component(weights.required, requiredCoverage) },
    preferred: { ...preferred, ...component(weights.preferred, preferredCoverage) },
    experience: { ...experience, ...component(weights.experience, experience.coverage) },
  };
  const rawPoints = components.required.rawPoints + components.preferred.rawPoints + components.experience.rawPoints;
  const unroundedScore = applicableBaseWeight ? rawPoints / applicableBaseWeight * 100 : null;
  return {
    scoringVersion,
    status: unroundedScore === null ? "insufficient_requirements" as const : "scored" as const,
    message: unroundedScore === null ? "Insufficient job requirements" : null,
    score: unroundedScore === null ? null : Math.round(unroundedScore),
    unroundedScore,
    applicableBaseWeight,
    rawPoints,
    components,
  };
}
