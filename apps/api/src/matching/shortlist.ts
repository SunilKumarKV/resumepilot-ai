import { NotFoundException } from "@nestjs/common";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.js";
import { campusJobWhere } from "../placement/access.js";
import { assessReadiness } from "../resumes/readiness.js";
import { comparisonInput, comparisonJob, effectiveProfile, evaluateComparison, jobFields, ownedResume } from "./comparison.js";

const distinct = (ids: string[]) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length;
export const shortlistInput = z.strictObject({
  resumeId: z.uuid(),
  jobIds: z.array(z.uuid()).min(2).max(3).refine(distinct),
});
export const resumeRankingInput = comparisonInput.omit({ resumeId: true }).extend({
  resumeIds: z.array(z.uuid()).min(2).max(20).refine(distinct),
});

export async function compareShortlist(db: Prisma.TransactionClient, userId: string, input: z.infer<typeof shortlistInput>) {
  const resume = await ownedResume(db, input.resumeId, userId);
  if (!resume) throw new NotFoundException("Resume not found.");
  const jobs = await db.campusJob.findMany({
    where: { id: { in: input.jobIds }, ...campusJobWhere(userId) },
    select: { ...jobFields, id: true, provider: true, cell: { select: { name: true } }, location: true, workMode: true, closingDate: true },
  });
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const unavailable = input.jobIds.flatMap((id, index) => byId.has(id.toLowerCase()) ? [] : [index + 1]);
  if (unavailable.length) throw new NotFoundException({
    message: `Replace unavailable listing(s) in position ${unavailable.join(", ")}.`,
  });
  const { profile } = effectiveProfile(resume.analysis);
  return input.jobIds.map((id) => {
    const job = byId.get(id.toLowerCase())!;
    return {
      result: evaluateComparison({ id: input.resumeId, fileName: resume.fileName }, { jobId: job.id, jobSource: "campus" }, job, profile),
      location: job.location, workMode: job.workMode, closingDate: job.closingDate,
    };
  });
}

export async function rankResumes(db: Prisma.TransactionClient, userId: string, input: z.infer<typeof resumeRankingInput>) {
  const job = await comparisonJob(db, userId, input);
  if (!job) throw new NotFoundException("Replace the selected job. It is no longer available.");
  const rows = await db.resume.findMany({
    where: { id: { in: input.resumeIds }, userId },
    select: { id: true, fileName: true, createdAt: true, format: true, extractedText: true, analysis: true },
  });
  if (rows.length !== input.resumeIds.length) throw new NotFoundException("One or more selected resumes were not found.");
  const ranked = rows.map((resume) => ({
    result: evaluateComparison({ id: resume.id, fileName: resume.fileName }, input, job, effectiveProfile(resume.analysis).profile),
    readiness: assessReadiness(resume.extractedText, undefined, resume.format).score,
    createdAt: resume.createdAt,
  }));
  ranked.sort((a, b) => (b.result.unroundedScore ?? -1) - (a.result.unroundedScore ?? -1) ||
    a.result.resume.id.localeCompare(b.result.resume.id));
  return ranked.map((item, index) => ({
    ...item,
    tied: item.result.unroundedScore !== null && [ranked[index - 1], ranked[index + 1]]
      .some((other) => other?.result.unroundedScore === item.result.unroundedScore),
  }));
}
