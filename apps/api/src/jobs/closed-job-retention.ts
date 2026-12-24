import type { PrismaClient } from "../generated/prisma/client.js";

export function closedRetentionDays(env = process.env) {
  const days = Number(env.JOB_CLOSED_RETENTION_DAYS);
  return Number.isSafeInteger(days) && days > 0 ? Math.min(days, 36_500) : 90;
}

export function pruneClosedProviderJobs(db: Pick<PrismaClient, "$executeRaw">, now = new Date(), env = process.env) {
  const cutoff = new Date(now.getTime() - closedRetentionDays(env) * 86_400_000);
  // All references are checked in the delete statement. Keep both FK and snapshot-only references.
  return db.$executeRaw`
    DELETE FROM campus_jobs AS job
    WHERE job.cell_id IS NULL AND job.external_id IS NOT NULL AND job.status = 'closed'
      AND (job.provider LIKE 'company:%' OR job.provider LIKE 'Adzuna:%')
      AND job.duplicate_of_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM campus_jobs AS other WHERE other.duplicate_of_id = job.id)
      AND job.updated_at < ${cutoff}
      AND NOT EXISTS (SELECT 1 FROM applications AS a WHERE a.campus_job_id = job.id)
      AND NOT EXISTS (SELECT 1 FROM job_notifications AS n WHERE n.job_id = job.id)
      AND NOT EXISTS (SELECT 1 FROM saved_external_jobs AS s WHERE s.url = job.application_url)
      AND NOT EXISTS (SELECT 1 FROM saved_analyses AS s WHERE s.job_id = job.id AND s.job_source = 'campus')
      AND NOT EXISTS (SELECT 1 FROM application_workflows AS w WHERE w.job_id = job.id AND w.job_source = 'campus')
      AND NOT EXISTS (SELECT 1 FROM career_goals AS g WHERE g.job->>'jobId' = job.id::text AND g.job->>'jobSource' = 'campus')
      AND NOT EXISTS (SELECT 1 FROM saved_job_searches AS s WHERE job.id = ANY(s.matched_job_ids))
  `;
}
