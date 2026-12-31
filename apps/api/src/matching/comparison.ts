import { showPracticeJobs, syntheticJobSource } from "../jobs/job-source-kind.js";
import { NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { EffectiveProfile } from "../analysis/schema.js";
import { review } from "../analysis/schema.js";
import type { Prisma } from "../generated/prisma/client.js";
import { campusJobWhere } from "../placement/access.js";
import { explainGaps } from "./gaps.js";
import { reviewedEvidence } from "./reviewed-evidence.js";
import { scoreMatch } from "./score.js";

export const comparisonInput = z.strictObject({
  resumeId: z.uuid(),
  jobId: z.uuid(),
  jobSource: z.enum(["private", "sample", "campus"]),
});

export const jobFields = {
  title: true, requiredSkills: true, preferredSkills: true, minimumExperienceYears: true,
} as const;

export function ownedResume(db: Prisma.TransactionClient, id: string, userId: string) {
  return db.resume.findUnique({
    where: { id, userId },
    select: { fileName: true, createdAt: true, archivedAt: true, builderDraft: true, editorRevision: true, analysis: {
      select: { extraction: true, edits: true, editVersion: true, extractedAt: true },
    } },
  });
}

export function hasReviewedProfile<T extends { extraction: unknown; edits: unknown }>(analysis: T | null): analysis is T {
  return analysis !== null && (analysis.extraction !== null || analysis.edits !== null);
}

export function effectiveProfile<T extends { extraction: unknown; edits: unknown }>(analysis: T | null) {
  if (!hasReviewedProfile(analysis)) {
    throw new UnprocessableEntityException({
      code: "resume_profile_missing",
      message: "Open the resume preview and analyze it or add profile entries before continuing.",
    });
  }
  return { ...review(analysis.extraction, analysis.edits), revision: analysis };
}

type JobSelection = Pick<z.infer<typeof comparisonInput>, "jobId" | "jobSource">;

export async function comparisonJob(db: Prisma.TransactionClient, userId: string, { jobId, jobSource }: JobSelection) {
  const select = { ...jobFields, company: true, description: true, experienceNote: true, updatedAt: true } as const;
  if (jobSource === "campus") {
    const job = await db.campusJob.findUnique({ where: { id: jobId, ...campusJobWhere(userId) },
      select: { ...select, provider: true, cell: { select: { name: true } } } });
    return job && { ...job, attribution: job.cell?.name ?? job.provider };
  }
  if (jobSource === "sample" && !showPracticeJobs()) return null;
  const job = jobSource === "sample"
    ? await db.catalogJob.findUnique({ where: { id: jobId }, select })
    : await db.jobDescription.findUnique({ where: { id: jobId, userId, ...(!showPracticeJobs() && { practice: false }) }, select: { ...select, practice: true, requirements: true } });
  return job && { ...job, attribution: null };
}

export function evaluateComparison(
  resume: { id: string; fileName: string },
  { jobId, jobSource }: JobSelection,
  requirements: Parameters<typeof scoreMatch>[1] & { reviewedRequirements?: unknown; requirements?: unknown; provider?: string | null; cell?: { name: string } | null; attribution?: string | null },
  profile: EffectiveProfile,
) {
  const match = scoreMatch(profile, requirements);
  const evidence = reviewedEvidence(profile, requirements, requirements.reviewedRequirements ?? requirements.requirements);
  const attribution = requirements.attribution ?? requirements.cell?.name ?? requirements.provider;
  return {
    resume,
    job: { id: jobId, title: requirements.title, source: jobSource, ...(attribution && { attribution }) },
    ...match,
    gaps: explainGaps(match),
    ...(evidence && { reviewedEvidence: evidence }),
  };
}

export async function buildComparison(db: Prisma.TransactionClient, userId: string, input: z.infer<typeof comparisonInput>) {
  const { resumeId } = input;
  const [resume, job] = await Promise.all([
    ownedResume(db, resumeId, userId),
    comparisonJob(db, userId, input),
  ]);
  if (!resume || !job) throw new NotFoundException("The selected resume or job was not found.");

  const { profile, schemaVersion, revision } = effectiveProfile(resume.analysis);
  const { updatedAt, title, requiredSkills, preferredSkills, minimumExperienceYears, experienceNote } = job;
  const reviewedRequirements = "requirements" in job ? job.requirements : null;
  const requirements = { title, requiredSkills, preferredSkills, minimumExperienceYears, experienceNote,
    ...(job.attribution && { attribution: job.attribution }),
    ...(reviewedRequirements ? { reviewedRequirements } : {}),
  };
  const practice = input.jobSource === "sample" || ("provider" in job && job.provider === syntheticJobSource) || ("practice" in job && job.practice === true);
  const result = evaluateComparison({ id: resumeId, fileName: resume.fileName }, input, requirements, profile);

  // Excerpts belong in the result evidence. Preserve the profile values the
  // scoring policy can read, without copying the resume or unrelated sections.
  const role = ({ name, details }: { name: string; details: string | null }) => ({ name, details });
  const snapshot = {
    schemaVersion: 1,
    profile: {
      schemaVersion,
      editVersion: revision.editVersion,
      extractedAt: revision.extractedAt?.toISOString() ?? null,
      skills: profile.skills.map(({ name }) => name),
      workExperience: result.components.experience.coverage === null ? [] : profile.workExperience.map(role),
      internships: result.components.experience.coverage === null ? [] : profile.internships.map(role),
    },
    requirements,
    result,
  };
  const comparisonToken = createHash("sha256").update(JSON.stringify([userId, updatedAt, snapshot])).digest("hex");
  return { snapshot, practice, comparison: { ...result, comparisonToken } };
}
