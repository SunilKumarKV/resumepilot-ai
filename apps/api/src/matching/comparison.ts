import { NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { z } from "zod";
import { review } from "../analysis/schema.js";
import type { Prisma } from "../generated/prisma/client.js";
import { explainGaps } from "./gaps.js";
import { scoreMatch } from "./score.js";

export const comparisonInput = z.strictObject({
  resumeId: z.uuid(),
  jobId: z.uuid(),
  jobSource: z.enum(["private", "sample"]),
});

export const jobFields = {
  title: true, requiredSkills: true, preferredSkills: true, minimumExperienceYears: true,
} as const;

export function ownedResume(db: Prisma.TransactionClient, id: string, userId: string) {
  return db.resume.findUnique({
    where: { id, userId },
    select: { fileName: true, analysis: {
      select: { extraction: true, edits: true, editVersion: true, extractedAt: true },
    } },
  });
}

export function effectiveProfile<T extends { extraction: unknown; edits: unknown }>(analysis: T | null) {
  if (!analysis || (analysis.extraction === null && analysis.edits === null)) {
    throw new UnprocessableEntityException({
      code: "resume_profile_missing",
      message: "Open the resume preview and analyze it or add profile entries before continuing.",
    });
  }
  return { ...review(analysis.extraction, analysis.edits), revision: analysis };
}

export async function buildComparison(db: Prisma.TransactionClient, userId: string, input: z.infer<typeof comparisonInput>) {
  const { resumeId, jobId, jobSource } = input;
  const select = { ...jobFields, experienceNote: true, updatedAt: true } as const;
  const [resume, job] = await Promise.all([
    ownedResume(db, resumeId, userId),
    jobSource === "sample"
      ? db.catalogJob.findUnique({ where: { id: jobId }, select })
      : db.jobDescription.findUnique({ where: { id: jobId, userId }, select }),
  ]);
  if (!resume || !job) throw new NotFoundException("The selected resume or job was not found.");

  const { profile, schemaVersion, revision } = effectiveProfile(resume.analysis);
  const { updatedAt, ...requirements } = job;
  const match = scoreMatch(profile, requirements);
  const result = {
    resume: { id: resumeId, fileName: resume.fileName },
    job: { id: jobId, title: requirements.title, source: jobSource },
    ...match,
    gaps: explainGaps(match),
  };

  // Excerpts belong in the scored evidence only. Preserve the profile values the
  // current policy can read, without copying the resume or unrelated sections.
  const role = ({ name, details }: { name: string; details: string | null }) => ({ name, details });
  const snapshot = {
    schemaVersion: 1,
    profile: {
      schemaVersion,
      editVersion: revision.editVersion,
      extractedAt: revision.extractedAt?.toISOString() ?? null,
      skills: profile.skills.map(({ name }) => name),
      workExperience: match.components.experience.coverage === null ? [] : profile.workExperience.map(role),
      internships: match.components.experience.coverage === null ? [] : profile.internships.map(role),
    },
    requirements,
    result,
  };
  const comparisonToken = createHash("sha256").update(JSON.stringify([userId, updatedAt, snapshot])).digest("hex");
  return { snapshot, comparison: { ...result, comparisonToken } };
}
