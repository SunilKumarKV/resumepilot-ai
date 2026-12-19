import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Allowance } from "../billing/allowance.js";
import { prepareResume } from "../analysis/schema.js";
import { DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { filteredCampusJobs, type LiveFilters } from "../jobs/live-filters.js";
import { effectiveProfile, ownedResume } from "../matching/comparison.js";
import { recordPrivacyEvent } from "../privacy/privacy-event.js";
import { canonicalSkill } from "../matching/skills.js";
import { campusJobWhere } from "../placement/access.js";
import { Embeddings } from "./embeddings.js";
import { JobIndex, revision, vectorLiteral } from "./job-index.js";

const minimumSimilarity = 0.42;
type Ranked = { id: string; title: string; description: string; similarity: number | null; keyword: boolean };

@Injectable()
export class SemanticSearch {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(Embeddings) private readonly embeddings: Embeddings,
    @Inject(JobIndex) private readonly index: JobIndex,
    @Inject(Allowance) private readonly allowance: Allowance,
  ) {}

  async rank(tx: Prisma.TransactionClient, userId: string, filters: LiveFilters, take: number, offset: number, vector: number[]) {
    const { q, ...selected } = filters;
    const where = await filteredCampusJobs(tx, userId, selected);
    const eligible = await tx.campusJob.findMany({ where, select: { id: true } });
    if (!eligible.length) return null;
    const ids = JSON.stringify(eligible.map(({ id }) => id));
    const [coverage] = await tx.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM campus_jobs j JOIN job_search.embeddings e ON e.job_id = j.id
        WHERE j.id IN (SELECT value::uuid FROM jsonb_array_elements_text(${ids}::jsonb))
          AND e.model = ${this.embeddings.version} AND e.embedding IS NOT NULL AND e.revision = ${revision}) AS exists`;
    if (!coverage?.exists) return null;
    const keywordWhere = await filteredCampusJobs(tx, userId, filters);
    const keyword = await tx.campusJob.findMany({ where: keywordWhere, select: { id: true } });
    const keywordIds = JSON.stringify(keyword.map(({ id }) => id));
    return tx.$queryRaw<Ranked[]>`
      WITH visible AS MATERIALIZED (
        SELECT j.id, j.title, left(j.description, 2000) AS description,
          k.id IS NOT NULL AS keyword,
          e.embedding
        FROM campus_jobs j
        JOIN (SELECT value::uuid AS id FROM jsonb_array_elements_text(${ids}::jsonb)) eligible ON eligible.id = j.id
        LEFT JOIN (SELECT value::uuid AS id FROM jsonb_array_elements_text(${keywordIds}::jsonb)) k ON k.id = j.id
        LEFT JOIN job_search.embeddings e ON e.job_id = j.id AND e.model = ${this.embeddings.version}
          AND e.revision = ${revision} AND e.embedding IS NOT NULL
      ), scored AS (
        SELECT id, title, description, keyword, 1 - (embedding OPERATOR(public.<=>) ${vectorLiteral(vector)}::public.vector) AS similarity
        FROM visible
      )
      SELECT * FROM scored WHERE keyword OR similarity >= ${minimumSimilarity}
      ORDER BY (CASE WHEN lower(title) = lower(${q ?? ""}) THEN 2 WHEN keyword THEN 1 ELSE 0 END
        + GREATEST(COALESCE(similarity, 0), 0)) DESC, id ASC
      LIMIT ${take} OFFSET ${offset}`;
  }

  async withQuery<T>(userId: string, q: string | undefined, run: (tx: Prisma.TransactionClient, vector: number[]) => Promise<T>) {
    if (!q || !this.embeddings.version) return null;
    try {
      if (!await this.index.available()) return null;
      const text = prepareResume(q);
      if (!text || /^\[redacted\]$/i.test(text)) return null;
      await this.allowance.reserve(userId);
      const vector = await this.embeddings.embed(text);
      return await this.db.$transaction((tx) => run(tx, vector), { isolationLevel: "RepeatableRead" });
    } catch {
      // The existing keyword search remains available if vector infrastructure or the provider fails.
      return null;
    }
  }

  async similarity(userId: string, resumeId: string, jobId: string) {
    const [resume, job] = await Promise.all([
      ownedResume(this.db, resumeId, userId),
      this.db.campusJob.findUnique({ where: { id: jobId, ...campusJobWhere(userId) },
        select: { id: true, title: true, requiredSkills: true, preferredSkills: true } }),
    ]);
    if (!resume || !job) throw new NotFoundException("The selected resume or listing was not found.");
    const { profile } = effectiveProfile(resume.analysis);
    const words = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}+#]+/gu)?.join(" ") ?? "";
    const requirements = new Set([...job.requiredSkills, ...job.preferredSkills].map(canonicalSkill));
    const title = " " + words(job.title) + " ";
    const skills = [...new Set(profile.skills.map(({ name }) => prepareResume(name))
      .filter((name) => Boolean(words(name)) && (requirements.has(canonicalSkill(name)) ||
        title.includes(" " + words(name) + " "))))].slice(0, 12);
    if (!skills.length) return { available: false, reason: "No relevant reviewed skill names were found." };
    const unavailable = { available: false, reason: "A current listing embedding is unavailable." };
    const [indexed] = await this.vectorForJob(jobId, userId);
    if (!indexed) return unavailable;
    const provider = this.embeddings.version?.startsWith("gemini:") ? "gemini" : "fake";
    await recordPrivacyEvent(this.db, userId, provider === "gemini" ? "consent_gemini_semantic_relevance" : "consent_fake_semantic_relevance");
    const result = await this.withQuery(userId, skills.join(", "), async (tx, vector) => {
      const visible = await tx.campusJob.findUnique({ where: { id: jobId, ...campusJobWhere(userId) }, select: { id: true } });
      if (!visible) return null;
      const [row] = await tx.$queryRaw<Array<{ similarity: number }>>`
        SELECT 1 - (e.embedding OPERATOR(public.<=>) ${vectorLiteral(vector)}::public.vector) AS similarity
        FROM job_search.embeddings e JOIN campus_jobs j ON e.job_id = j.id
        WHERE j.id = ${jobId}::uuid AND e.model = ${this.embeddings.version}
          AND e.embedding IS NOT NULL AND e.revision = ${revision}`;
      return row ?? null;
    });
    return result ? { available: true, similarity: Math.round(result.similarity * 100) / 100, skills } : unavailable;
  }

  private async vectorForJob(jobId: string, userId: string) {
    try {
      if (!await this.index.available()) return [];
      return await this.db.$transaction(async (tx) => {
        const visible = await tx.campusJob.findUnique({ where: { id: jobId, ...campusJobWhere(userId) }, select: { id: true } });
        if (!visible) return [];
        return tx.$queryRaw<Array<{ id: string }>>`
          SELECT j.id FROM job_search.embeddings e JOIN campus_jobs j ON j.id = e.job_id
          WHERE j.id = ${jobId}::uuid AND e.embedding IS NOT NULL AND e.model = ${this.embeddings.version}
            AND e.revision = ${revision}`;
      }, { isolationLevel: "RepeatableRead" });
    } catch { return []; }
  }
}
