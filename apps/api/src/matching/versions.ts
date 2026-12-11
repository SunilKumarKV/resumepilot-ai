import { NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { z } from "zod";
import type { ProfileEntry } from "../analysis/schema.js";
import type { Prisma } from "../generated/prisma/client.js";
import { comparisonInput, comparisonJob, effectiveProfile, evaluateComparison, hasReviewedProfile, ownedResume } from "./comparison.js";
import { canonicalSkill } from "./skills.js";

export const versionInput = comparisonInput.omit({ resumeId: true }).extend({
  beforeId: z.uuid(),
  afterId: z.uuid(),
}).refine(({ beforeId, afterId }) => beforeId.toLowerCase() !== afterId.toLowerCase());

type Result = ReturnType<typeof evaluateComparison>;
type Change = {
  id: string;
  requirement: string;
  category: "required" | "preferred" | "experience";
  kind: "new" | "lost" | "coverage" | "wording" | "unchanged";
  remaining: boolean;
  explanation: string;
};

function evidenceText(entries: ProfileEntry[]) {
  return JSON.stringify(entries.map((entry) => JSON.stringify([
    entry.name, entry.details, entry.origin, entry.origin === "ai" ? entry.sourceExcerpt : null,
  ])).sort());
}

export function requirementChanges(before: Result, after: Result): Change[] {
  const changes: Change[] = [];
  for (const category of ["required", "preferred"] as const) {
    const previous = new Map(before.components[category].requirements.map((item) => [canonicalSkill(item.name), item]));
    for (const item of after.components[category].requirements) {
      const key = canonicalSkill(item.name);
      const original = previous.get(key);
      if (!original) continue;
      const identity = { id: `${category}:${key}`, requirement: item.name, category };
      if (item.status !== original.status) {
        changes.push(item.status === "matched"
          ? { ...identity, kind: "new", remaining: false, explanation: "The After resume now shows evidence for this skill." }
          : { ...identity, kind: "lost", remaining: true, explanation: "The After resume leaves this skill unevidenced." });
      } else if (item.status === "unevidenced") {
        changes.push({ ...identity, kind: "unchanged", remaining: true, explanation: "Both resumes leave this skill unevidenced." });
      } else if (evidenceText(original.evidence) !== evidenceText(item.evidence)) {
        changes.push({ ...identity, kind: "wording", remaining: false, explanation: "The evidence wording or source changed. Both versions match the same normalized skill." });
      }
    }
  }

  const earlier = before.components.experience;
  const later = after.components.experience;
  if (earlier.coverage !== null && later.coverage !== null) {
    const remaining = later.coverage < 1;
    const evidenceChanged = earlier.evidencedMonths !== later.evidencedMonths ||
      evidenceText(earlier.evidence) !== evidenceText(later.evidence);
    const kind = earlier.evidencedMonths === 0 && later.evidencedMonths > 0 ? "new"
      : earlier.evidencedMonths > 0 && later.evidencedMonths === 0 ? "lost"
      : earlier.coverage !== later.coverage ? "coverage"
      : evidenceChanged ? "wording" : "unchanged";

    if (kind !== "unchanged" || remaining) {
      changes.push({
        id: "experience:minimum",
        category: "experience",
        requirement: `Minimum ${later.minimumYears} ${later.minimumYears === 1 ? "year" : "years"} of relevant experience`,
        kind, remaining,
        explanation: kind === "wording"
          ? "The experience evidence changed. Both versions cover the same share of the experience minimum."
          : `Documented relevant experience: ${earlier.evidencedMonths} months before and ${later.evidencedMonths} months after.`,
      });
    }
  }
  return changes;
}

export async function compareVersions(db: Prisma.TransactionClient, userId: string, input: z.infer<typeof versionInput>) {
  const [beforeResume, afterResume, job] = await Promise.all([
    ownedResume(db, input.beforeId, userId),
    ownedResume(db, input.afterId, userId),
    comparisonJob(db, userId, input),
  ]);
  if (!beforeResume || !afterResume || !job) throw new NotFoundException("The selected resumes or job were not found.");

  const missing = [];
  if (!hasReviewedProfile(beforeResume.analysis)) missing.push({ id: input.beforeId, side: "Before" });
  if (!hasReviewedProfile(afterResume.analysis)) missing.push({ id: input.afterId, side: "After" });
  if (missing.length) throw new UnprocessableEntityException({ code: "resume_profile_missing", message: "Each resume needs a reviewed profile.", missing });

  const before = evaluateComparison({ id: input.beforeId, fileName: beforeResume.fileName }, input, job, effectiveProfile(beforeResume.analysis).profile);
  const after = evaluateComparison({ id: input.afterId, fileName: afterResume.fileName }, input, job, effectiveProfile(afterResume.analysis).profile);
  const delta = before.score === null || after.score === null ? null : after.score - before.score;
  return {
    before: { result: before, uploadedAt: beforeResume.createdAt },
    after: { result: after, uploadedAt: afterResume.createdAt },
    delta,
    changes: requirementChanges(before, after),
  };
}
