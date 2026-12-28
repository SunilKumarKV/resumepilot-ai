import { showPracticeJobs, syntheticJobSource } from "../jobs/job-source-kind.js";
import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { prepareResume } from "../analysis/schema.js";
import { Embeddings } from "./embeddings.js";

// All expressions use the same controlled table alias. Fingerprint only fields
// used for embedding, so source sync timestamps do not trigger unnecessary work.
export const revision = Prisma.sql`encode(sha256(convert_to(jsonb_build_array(
  j.title, j.description, j.required_skills, j.preferred_skills, j.minimum_experience_years, j.experience_note
)::text, 'UTF8')), 'hex')`;
export const published = () => Prisma.sql`j.status = 'published'
  AND (j.closing_date IS NULL OR j.closing_date >= (now() AT TIME ZONE 'UTC')::date)
  AND (j.cell_id IS NOT NULL OR j.provider IS NOT NULL)
  AND (${showPracticeJobs()} OR j.provider IS DISTINCT FROM ${syntheticJobSource})`;
export async function embeddingsTableExists(db: Pick<Prisma.TransactionClient, "$queryRaw">) {
  const [row] = await db.$queryRaw<Array<{ ready: boolean }>>`
    SELECT to_regclass('job_search.embeddings') IS NOT NULL AS ready`;
  return Boolean(row?.ready);
}

export async function enqueueJobEmbeddings(db: Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">,
  model: string, limit: number, jobIds?: string[]) {
  if (!await embeddingsTableExists(db)) return 0;
  return db.$executeRaw`
    INSERT INTO job_search.embeddings (job_id, revision, model)
    SELECT j.id, ${revision}, ${model}
    FROM campus_jobs j LEFT JOIN job_search.embeddings e ON e.job_id = j.id
    WHERE ${published()} ${jobIds ? Prisma.sql`AND j.id IN (${Prisma.join(jobIds.map((id) => Prisma.sql`${id}::uuid`))})` : Prisma.empty}
      AND (e.job_id IS NULL OR e.revision <> ${revision} OR e.model <> ${model})
    ORDER BY j.updated_at, j.id LIMIT ${limit}
    ON CONFLICT (job_id) DO UPDATE SET revision = EXCLUDED.revision, model = EXCLUDED.model,
      embedding = NULL, attempts = 0, next_attempt = now(), lease_until = NULL, lease_token = NULL, completed_at = NULL
    WHERE job_search.embeddings.revision <> EXCLUDED.revision OR job_search.embeddings.model <> EXCLUDED.model`;
}

export async function embeddingsWaiting(db: Pick<Prisma.TransactionClient, "$queryRaw">, model: string | null) {
  if (!model || !await embeddingsTableExists(db)) return null;
  const [row] = await db.$queryRaw<Array<{ count: number }>>`
    SELECT count(*)::int AS count FROM campus_jobs j LEFT JOIN job_search.embeddings e ON e.job_id = j.id
    WHERE ${published()} AND j.duplicate_of_id IS NULL
      AND (e.embedding IS NULL OR e.revision <> ${revision} OR e.model <> ${model})`;
  return row?.count ?? 0;
}

export const vectorLiteral = (values: number[]) => JSON.stringify(values);

@Injectable()
export class JobIndex {
  private scanAt = 0;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(Embeddings) private readonly provider: Embeddings,
  ) {}

  async available(tx: Prisma.TransactionClient = this.db) {
    if (!this.provider.version) return false;
    return embeddingsTableExists(tx);
  }

  async enqueue(limit = 100, jobId?: string) {
    if (!this.provider.version) return 0;
    return enqueueJobEmbeddings(this.db, this.provider.version, limit, jobId ? [jobId] : undefined);
  }

  async processOne(jobId?: string) {
    const model = this.provider.version;
    if (!model || !await this.available()) return false;
    const token = randomUUID();
    const [claim] = await this.db.$queryRaw<Array<{ id: string; revision: string; attempts: number }>>`
      WITH next_job AS (
        SELECT e.job_id FROM job_search.embeddings e JOIN campus_jobs j ON j.id = e.job_id
        WHERE e.model = ${model} ${jobId ? Prisma.sql`AND j.id = ${jobId}::uuid` : Prisma.empty} AND e.embedding IS NULL AND e.attempts < 3 AND e.revision = ${revision}
          AND e.next_attempt <= now() AND (e.lease_until IS NULL OR e.lease_until <= now()) AND ${published()}
        ORDER BY e.next_attempt, e.job_id FOR UPDATE OF e SKIP LOCKED LIMIT 1
      )
      UPDATE job_search.embeddings e SET attempts = e.attempts + 1,
        lease_until = now() + interval '45 seconds', lease_token = ${token}::uuid
      FROM next_job WHERE e.job_id = next_job.job_id RETURNING e.job_id AS id, e.revision, e.attempts`;
    if (!claim) return false;
    const [job] = await this.db.$queryRaw<Array<{
      title: string; description: string; requiredSkills: string[]; preferredSkills: string[];
      minimumExperienceYears: number | null; experienceNote: string | null;
    }>>`
      SELECT j.title, left(j.description, 6000) AS description,
        j.required_skills AS "requiredSkills", j.preferred_skills AS "preferredSkills",
        j.minimum_experience_years AS "minimumExperienceYears", j.experience_note AS "experienceNote"
      FROM campus_jobs j WHERE j.id = ${claim.id}::uuid AND ${revision} = ${claim.revision} AND ${published()}`;
    if (!job) return true;
    try {
      const facts = [job.title, job.requiredSkills.join(", "), job.preferredSkills.join(", "),
        job.minimumExperienceYears === null ? "" : `Minimum experience: ${job.minimumExperienceYears} years`,
        job.experienceNote ?? "", job.description.slice(0, 6000)];
      const input = prepareResume(facts.join("\n")).slice(0, 12_000);
      const embedding = await this.provider.embed(input);
      // A source edit, closure, removal, lease expiry or model rollover fences this write.
      await this.db.$executeRaw`
        UPDATE job_search.embeddings e SET embedding = ${vectorLiteral(embedding)}::public.vector,
          completed_at = now(), lease_until = NULL, lease_token = NULL
        FROM campus_jobs j WHERE e.job_id = j.id AND j.id = ${claim.id}::uuid AND e.model = ${model}
          AND e.lease_token = ${token}::uuid AND e.lease_until > now() AND e.revision = ${claim.revision}
          AND e.revision = ${revision} AND ${published()}`;
    } catch {
      await this.db.$executeRaw`
        UPDATE job_search.embeddings SET lease_until = NULL, lease_token = NULL,
          next_attempt = now() + ${claim.attempts * 10}::int * interval '1 second'
        WHERE job_id = ${claim.id}::uuid AND lease_token = ${token}::uuid`;
    }
    return true;
  }

  async tick() {
    if (!this.provider.version) return;
    if (Date.now() >= this.scanAt) {
      await this.enqueue();
      this.scanAt = Date.now() + 20_000;
    }
    await this.processOne();
  }
}
