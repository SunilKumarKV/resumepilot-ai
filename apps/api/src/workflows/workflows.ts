import { BadRequestException, ConflictException, HttpException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { validate } from "../accounts/validation.js";
import { AnalysisService } from "../analysis/analysis.service.js";
import { prepareResume, sections, type EffectiveProfile } from "../analysis/schema.js";
import { tailoringFacts } from "../analysis/tailoring.js";
import { Allowance } from "../billing/allowance.js";
import type { CareerContext } from "../career/roadmap.js";
import { DatabaseService } from "../database/database.module.js";
import { editorContent } from "../documents/document-input.js";
import { createResumeSnapshot, resumeEditorContent } from "../documents/resume-snapshot.js";
import { Prisma, type ApplicationWorkflow, type ApplicationWorkflowStep } from "../generated/prisma/client.js";
import { comparisonInput, comparisonJob, effectiveProfile, evaluateComparison, hasReviewedProfile, ownedResume } from "../matching/comparison.js";
import { explainGaps } from "../matching/gaps.js";
import { scoreMatch } from "../matching/score.js";
import { requireWorkflowRevision, workflowRevision } from "./source.js";

const kinds = z.enum(["tailoring", "interview", "career"]);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const approval = z.strictObject({ revision, provider: z.enum(["fake", "gemini"]), consent: z.literal(true) });
const openInput = comparisonInput.extend({ requestId: z.uuid() });
const saveInput = z.strictObject({ revision, consent: z.literal(true),
  accept: z.array(z.number().int().min(0).max(3)).min(1).max(4).refine((items) => new Set(items).size === items.length),
});
const suggestionsSchema = z.object({ suggestions: z.array(z.object({
  kind: z.enum(["summary", "bullet"]), factId: z.string().max(80), original: z.string(),
  text: z.string().min(1).max(500),
})).max(4), applied: z.array(z.number().int()).optional() });
const missing = () => new NotFoundException("Preparation workflow or source not found.");
const stale = () => new ConflictException("The approved inputs changed. Review the current resume and job before continuing.");
const cancelled = () => new ConflictException("This workflow was cancelled.");
const retryLimit = 3;
// Prisma's PostgreSQL adapter nests SQLSTATE for raw statements.
const rawSerializationConflict = z.object({
  driverAdapterError: z.object({ cause: z.object({ originalCode: z.literal("40001") }) }),
});

@Injectable()
export class Workflows {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AnalysisService) private readonly analysis: AnalysisService,
    @Inject(Allowance) private readonly allowance: Allowance) {}

  private async sources(db: Prisma.TransactionClient, userId: string, selection: z.infer<typeof comparisonInput>) {
    const [resume, job] = await Promise.all([
      ownedResume(db, selection.resumeId, userId), comparisonJob(db, userId, selection),
    ]);
    if (!resume || resume.archivedAt || resume.builderDraft || !job) throw missing();
    const revision = workflowRevision(selection.resumeId, selection.jobId, resume, job);
    const profile = hasReviewedProfile(resume.analysis) ? effectiveProfile(resume.analysis).profile : null;
    return { resume, job, revision, profile };
  }

  private async lock(db: Prisma.TransactionClient, userId: string, id: string) {
    await db.$queryRaw`SELECT id FROM application_workflows WHERE id = ${id}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
    const flow = await db.applicationWorkflow.findFirst({ where: { id, userId } });
    if (!flow) throw missing();
    return flow;
  }

  async list(userId: string) {
    const rows = await this.db.applicationWorkflow.findMany({ where: { userId },
      select: { id: true, createdAt: true, cancelledAt: true, resume: { select: { fileName: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 30 });
    return rows;
  }

  async open(userId: string, body: unknown) {
    const selection = validate(openInput, body);
    const existing = await this.db.applicationWorkflow.findUnique({ where: { userId_requestId: { userId, requestId: selection.requestId } } });
    if (existing && (existing.sourceResumeId !== selection.resumeId || existing.jobId !== selection.jobId || existing.jobSource !== selection.jobSource)) {
      throw new ConflictException("This request already belongs to a different preparation workflow.");
    }
    if (existing) return { id: existing.id };
    const { revision } = await this.sources(this.db, userId, selection);
    await this.db.applicationWorkflow.createMany({ skipDuplicates: true,
      data: { ...selection, userId, sourceResumeId: selection.resumeId, revision },
    });
    const flow = await this.db.applicationWorkflow.findUniqueOrThrow({
      where: { userId_requestId: { userId, requestId: selection.requestId } },
    });
    if (flow.sourceResumeId !== selection.resumeId || flow.jobId !== selection.jobId || flow.jobSource !== selection.jobSource) throw stale();
    return { id: flow.id };
  }

  async view(userId: string, id: string) {
    return this.db.$transaction(async (db) => {
      const flow = await db.applicationWorkflow.findFirst({ where: { id, userId }, include: {
        steps: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
      } });
      if (!flow) throw missing();
      const { resume, job, profile, revision } = await this.sources(db, userId, flow);
      const comparison = profile ? evaluateComparison({ id: flow.resumeId, fileName: resume.fileName }, flow, job, profile) : null;
      return {
        id, resumeId: flow.resumeId, fileName: resume.fileName, jobId: flow.jobId, jobSource: flow.jobSource, jobTitle: job.title,
        requirements: { required: job.requiredSkills, preferred: job.preferredSkills, years: job.minimumExperienceYears },
        revision: flow.revision, latestRevision: revision, cancelledAt: flow.cancelledAt, comparison,
        provider: this.analysis.jobAnalysisProvider(),
        allowance: await this.allowance.status(userId),
        plan: {
          tailoring: profile ? tailoringFacts(profile, job.requiredSkills, job.preferredSkills) : [],
          interview: profile?.projects.slice(0, 2).map(({ id, name }) => ({ id, name: prepareResume(name) })) ?? [],
          career: profile ? this.careerContext(job, flow.jobId, profile).evidence : [],
        },
        steps: flow.steps.map(({ id, kind, state, revision, error, result, attempts, savedResumeId }) => ({
          id, kind, state, revision, error, result, attempts, savedResumeId,
        })),
      };
    }, { isolationLevel: "RepeatableRead" });
  }

  async refresh(userId: string, id: string, body: unknown) {
    const approved = validate(z.strictObject({ revision }), body);
    return this.db.$transaction(async (db) => {
      const flow = await this.lock(db, userId, id);
      if (flow.cancelledAt) throw cancelled();
      const { revision } = await this.sources(db, userId, flow);
      if (revision !== approved.revision) throw stale();
      if (revision !== flow.revision) {
        await db.applicationWorkflowStep.updateMany({ where: { workflowId: id, state: { in: ["queued", "running"] } },
          data: { state: "skipped", leaseToken: null, leaseUntil: null } });
        await db.applicationWorkflow.update({ where: { id }, data: { revision } });
      }
      return { id };
    });
  }

  async approve(userId: string, id: string, kindValue: string, body: unknown) {
    const kind = validate(kinds, kindValue);
    const approved = validate(approval, body);
    return this.db.$transaction(async (db) => {
      const flow = await this.lock(db, userId, id);
      if (flow.cancelledAt) throw cancelled();
      const source = await this.sources(db, userId, flow);
      if (source.revision !== flow.revision || approved.revision !== flow.revision) throw stale();
      if (!source.profile) throw new BadRequestException("Review the resume profile before approving an AI step.");
      if (kind === "tailoring" && !tailoringFacts(source.profile, source.job.requiredSkills, source.job.preferredSkills).length) {
        throw new BadRequestException("Review relevant resume evidence before requesting tailoring.");
      }
      if (approved.provider !== this.analysis.jobAnalysisProvider()) throw new ConflictException("The AI provider changed. Reopen the plan.");
      const where = { workflowId_kind_revision: { workflowId: id, kind, revision: flow.revision } };
      const previous = await db.applicationWorkflowStep.findUnique({ where });
      if (previous && previous.provider !== approved.provider) throw new ConflictException("The approved provider changed. Start a new workflow.");
      if (previous?.state === "failed") {
        if (previous.attempts >= retryLimit || previous.error === "source_changed") throw new ConflictException("This step cannot be retried. Review the inputs or start a new workflow.");
        return db.applicationWorkflowStep.update({ where, data: { state: "queued", error: null, availableAt: new Date() }, select: { id: true } });
      }
      if (previous) return { id: previous.id };
      await this.allowance.reserve(userId, db);
      return db.applicationWorkflowStep.create({ data: { ...where.workflowId_kind_revision, provider: approved.provider }, select: { id: true } });
    });
  }

  async skip(userId: string, id: string, kindValue: string) {
    const kind = validate(kinds, kindValue);
    await this.db.$transaction(async (db) => {
      const flow = await this.lock(db, userId, id);
      if (flow.cancelledAt) throw cancelled();
      const { revision } = await this.sources(db, userId, flow);
      if (revision !== flow.revision) throw stale();
      await db.applicationWorkflowStep.upsert({
        where: { workflowId_kind_revision: { workflowId: id, kind, revision } },
        create: { workflowId: id, kind, revision, state: "skipped" }, update: {},
      });
    });
  }

  async cancel(userId: string, id: string) {
    await this.db.$transaction(async (db) => {
      const flow = await this.lock(db, userId, id);
      if (flow.cancelledAt) return;
      await db.applicationWorkflow.update({ where: { id }, data: { cancelledAt: new Date() } });
      await db.applicationWorkflowStep.updateMany({ where: { workflowId: id, state: { in: ["queued", "running"] } },
        data: { state: "skipped", leaseToken: null, leaseUntil: null } });
    });
  }

  async remove(userId: string, id: string) {
    const { count } = await this.db.applicationWorkflow.deleteMany({ where: { id, userId } });
    if (!count) throw missing();
  }

  async apply(userId: string, id: string, stepId: string, body: unknown) {
    const approved = validate(saveInput, body);
    return this.retryWrite(async (db) => {
      const flow = await this.lock(db, userId, id);
      if (flow.cancelledAt) throw cancelled();
      const step = await db.applicationWorkflowStep.findFirst({ where: { id: stepId, workflowId: id, kind: "tailoring", state: "completed" } });
      if (!step) throw missing();
      const parsed = suggestionsSchema.parse(step.result);
      const accepted = [...approved.accept].sort((left, right) => left - right);
      if (step.savedResumeId) {
        if (JSON.stringify(parsed.applied) !== JSON.stringify(accepted)) throw new ConflictException("This step already produced a saved version.");
        return { id: step.savedResumeId };
      }
      const source = await this.sources(db, userId, flow);
      if (step.revision !== flow.revision || approved.revision !== flow.revision || source.revision !== flow.revision) throw stale();
      const selected = accepted.map((position) => parsed.suggestions[position]);
      if (selected.some((item) => !item)) throw new BadRequestException("Select suggestions from this step.");
      const resume = await db.resume.findUniqueOrThrow({ where: { id: flow.resumeId, userId }, include: { analysis: true } });
      const content = resumeEditorContent(resume);
      for (const item of selected) {
        if (item.kind === "summary") {
          content.summary = item.text;
          continue;
        }
        const section = sections.find((key) => item.factId.startsWith(key + ":"));
        const fact = section && source.profile?.[section].find(({ id }) => item.factId === section + ":" + id);
        if (!section || !fact || item.text.length > 350) throw new BadRequestException("This bullet cannot be applied in the resume builder.");
        const entries = content.sections[section].filter((entry) =>
          entry.name === fact.name && (entry.details ?? entry.bullets[0]?.slice(0, 180) ?? null) === fact.details);
        if (entries.length !== 1 || entries[0].bullets.length >= 12) {
          throw new BadRequestException("Open the builder and review the matching resume entry before applying this bullet.");
        }
        entries[0].bullets.unshift(item.text);
      }
      const saved = await createResumeSnapshot(db, userId, resume.sourceResumeId ?? resume.id, editorContent.parse(content));
      const next = await this.sources(db, userId, { ...flow, resumeId: saved.id });
      await db.applicationWorkflowStep.update({ where: { id: stepId }, data: { savedResumeId: saved.id, result: { ...parsed, applied: accepted } } });
      await db.applicationWorkflowStep.updateMany({ where: { workflowId: id, state: { in: ["queued", "running"] } },
        data: { state: "skipped", leaseToken: null, leaseUntil: null } });
      await db.applicationWorkflow.update({ where: { id }, data: { resumeId: saved.id, revision: next.revision } });
      return saved;
    });
  }

  private async retryWrite<T>(write: (db: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.$transaction(write, { isolationLevel: "RepeatableRead" });
      } catch (error) {
        const serializationConflict = error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" || (error.code === "P2010" && rawSerializationConflict.safeParse(error.meta).success));
        if (!serializationConflict || attempt >= 2) throw error;
      }
    }
  }

  private careerContext(job: Awaited<ReturnType<Workflows["sources"]>>["job"], jobId: string, profile: EffectiveProfile): CareerContext {
    const evidence: CareerContext["evidence"] = [];
    for (const [kind, values] of [["required", job.requiredSkills], ["preferred", job.preferredSkills]] as const) {
      for (const value of values) {
        const topic = prepareResume(value).slice(0, 160);
        if (topic && !topic.includes("[redacted]")) evidence.push({ kind, topic, source: jobId });
      }
    }
    const gaps = explainGaps(scoreMatch(profile, job)).flatMap(({ category, items }) =>
      items.map(({ requirement }) => ({ kind: category, topic: prepareResume(requirement).slice(0, 160), source: jobId })))
      .filter(({ topic }) => topic && !topic.includes("[redacted]"));
    if (gaps.length) evidence.splice(0, evidence.length, ...gaps);
    const role = prepareResume(job.title).slice(0, 120) || "Selected role";
    return { role, weeklyMinutes: 120, targetDate: null, question: "Plan practical learning for this role.",
      evidence: evidence.length ? evidence.slice(0, 20) : [{ kind: "role", topic: role, source: jobId }] };
  }

  private async execute(flow: ApplicationWorkflow, step: ApplicationWorkflowStep) {
    const source = await this.sources(this.db, flow.userId, flow);
    requireWorkflowRevision(step.revision, flow.resumeId, flow.jobId, source.resume, source.job);
    if (!step.provider || step.provider !== this.analysis.jobAnalysisProvider()) throw stale();
    if (!await this.db.applicationWorkflowStep.findFirst({ where: { id: step.id, state: "running", leaseToken: step.leaseToken,
      leaseUntil: { gt: new Date() }, workflow: { cancelledAt: null, revision: step.revision } }, select: { id: true } })) throw cancelled();
    const input = { jobId: flow.jobId, jobSource: flow.jobSource, provider: step.provider, consent: true };
    if (step.kind === "tailoring") return this.analysis.tailor(flow.resumeId, flow.userId, input, step.revision);
    if (step.kind === "interview") return this.analysis.practice(flow.userId, { jobId: flow.jobId, jobSource: flow.jobSource, provider: step.provider, resumeId: flow.resumeId,
      projectIds: source.profile?.projects.slice(0, 2).map(({ id }) => id) ?? [] }, undefined, step.revision);
    return { milestones: await this.analysis.careerRoadmap(flow.userId, step.provider, this.careerContext(source.job, flow.jobId, effectiveProfile(source.resume.analysis).profile), true) };
  }

  async processOne() {
    await this.db.applicationWorkflowStep.updateMany({ where: { state: "running", attempts: { gte: retryLimit }, leaseUntil: { lte: new Date() } },
      data: { state: "failed", error: "worker_interrupted", leaseToken: null, leaseUntil: null } });
    const token = randomUUID();
    const [row] = await this.db.$queryRaw<{ id: string }[]>`
      WITH next AS (
        SELECT s.id FROM application_workflow_steps s
        JOIN application_workflows w ON w.id = s.workflow_id
        WHERE w.cancelled_at IS NULL AND w.revision = s.revision AND s.attempts < ${retryLimit}::int
        AND ((s.state = 'queued' AND s.available_at <= now()) OR (s.state = 'running' AND s.lease_until <= now()))
        ORDER BY s.available_at, s.id FOR UPDATE OF s SKIP LOCKED LIMIT 1
      )
      UPDATE application_workflow_steps s SET state = 'running', attempts = attempts + 1,
        lease_until = now() + interval '270 seconds', lease_token = ${token}::uuid
      FROM next WHERE s.id = next.id RETURNING s.id`;
    if (!row) return false;
    const step = await this.db.applicationWorkflowStep.findFirst({ where: { id: row.id, leaseToken: token }, include: { workflow: true } });
    if (!step) return true;
    const right = { id: row.id, state: "running" as const, leaseToken: token, leaseUntil: { gt: new Date() } };
    try {
      const result = await this.execute(step.workflow, step);
      await this.db.$transaction(async (db) => {
        const current = await this.lock(db, step.workflow.userId, step.workflowId);
        if (current.cancelledAt || current.revision !== step.revision) return;
        const source = await this.sources(db, current.userId, current);
        if (source.revision !== step.revision) throw stale();
        await db.applicationWorkflowStep.updateMany({ where: { ...right, leaseUntil: { gt: new Date() } },
          data: { state: "completed", result, error: null, leaseToken: null, leaseUntil: null } });
      });
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 500;
      const category = status === 404 || status === 409 ? "source_changed" : status === 504 ? "provider_timeout" :
        status === 429 ? "rate_limited" : "step_failed";
      await this.db.applicationWorkflowStep.updateMany({ where: { ...right, leaseUntil: { gt: new Date() } },
        data: { state: "failed", error: category, leaseToken: null, leaseUntil: null } });
    }
    return true;
  }
}
