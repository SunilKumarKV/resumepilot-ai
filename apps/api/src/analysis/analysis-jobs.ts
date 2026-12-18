import {
  Body, ConflictException, Controller, Get, Header, HttpCode, HttpException, Inject, Injectable,
  NotFoundException, Param, Post, Req, ServiceUnavailableException, UseFilters, UseGuards,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AttemptLimit, AnalysisRateFilter, RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";
import { isSavedVersion, editorMetadata } from "../documents/document-input.js";
import { Prisma, type ResumeAnalysisJob } from "../generated/prisma/client.js";
import { recordPrivacyEvent } from "../privacy/privacy-event.js";
import { AnalysisService } from "./analysis.service.js";
import { generationSchema } from "./schema.js";

const queueInput = generationSchema.extend({ requestId: z.uuid() });
const noStore = Header("Cache-Control", "private, no-store");
const active = ["queued", "running"];
const maxAttempts = 3;
const leaseSeconds = 180;
const missing = () => new NotFoundException("Resume or analysis job not found.");
const failures = {
  provider_timeout: "The provider timed out. Try analysis again.",
  provider_error: "The provider could not return verified results. Try analysis again.",
  provider_changed: "The analysis provider changed. Review the transfer and try again.",
  unusable_text: "No usable text remained after contact and instruction filtering.",
  source_changed: "The saved profile changed while this job was pending. Start a fresh analysis if needed.",
  worker_interrupted: "The worker could not complete the job. Try analysis again.",
} as const;
type Failure = keyof typeof failures;

function view({ id, resumeId, state, attempts, failure, createdAt, finishedAt }: ResumeAnalysisJob) {
  return { id, resumeId, state, attempts, failure, createdAt, finishedAt,
    message: failure ? failures[failure as Failure] ?? failures.worker_interrupted : null };
}

function checked(id: string) {
  if (!z.uuid().safeParse(id).success) throw missing();
  return id;
}

@Injectable()
export class AnalysisJobs {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AnalysisService) private readonly analysis: AnalysisService,
    @Inject(AttemptLimit) private readonly limits: AttemptLimit,
  ) {}

  async enqueue(resumeId: string, userId: string, body: unknown) {
    const { provider, requestId } = validate(queueInput, body);
    return this.db.$transaction(async (tx) => {
      // Serialize submissions by owning resume so a retry cannot reserve another slot.
      const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM resumes WHERE id = ${resumeId}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
      if (!locked) throw missing();
      const previous = await tx.resumeAnalysisJob.findUnique({ where: { resumeId_requestId: { resumeId, requestId } } });
      if (previous) {
        if (previous.provider !== provider) throw new ConflictException("This request ID was used with a different provider.");
        return view(previous);
      }
      const resume = await tx.resume.findUniqueOrThrow({ where: { id: resumeId }, select: editorMetadata });
      if (resume.builderDraft || isSavedVersion(resume)) throw new ConflictException("This resume version cannot be analyzed.");
      const current = await tx.resumeAnalysisJob.findFirst({ where: { resumeId, state: { in: active } } });
      if (current) {
        // A different request must not become a replay of work it did not start.
        throw new ConflictException("An analysis job is already active for this resume. Check its status before retrying.");
      }
      const configured = this.analysis.jobAnalysisProvider();
      if (configured === "disabled") throw new ServiceUnavailableException("Analysis is unavailable. Your saved profile is still available.");
      if (configured !== provider) throw new ConflictException("The provider changed. Reload and review the transfer.");
      await this.limits.generation(userId, tx);
      const { editVersion, generationVersion } = await tx.resumeAnalysis.upsert({
        where: { resumeId }, create: { resumeId }, update: {}, select: { editVersion: true, generationVersion: true },
      });
      await recordPrivacyEvent(tx, userId, `consent_${provider}_resume`);
      return view(await tx.resumeAnalysisJob.create({ data: { resumeId, requestId, provider, editVersion, generationVersion } }));
    });
  }

  async latest(resumeId: string, userId: string) {
    if (!await this.db.resume.findUnique({ where: { id: resumeId, userId }, select: { id: true } })) throw missing();
    const job = await this.db.resumeAnalysisJob.findFirst({
      where: { resumeId, resume: { userId } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return { job: job ? view(job) : null };
  }

  async status(id: string, userId: string) {
    const job = await this.db.resumeAnalysisJob.findUnique({ where: { id, resume: { userId } } });
    if (!job) throw missing();
    return view(job);
  }

  async processOne(): Promise<boolean> {
    const leaseToken = randomUUID();
    await this.db.resumeAnalysisJob.updateMany({
      where: { state: "running", attempts: { gte: maxAttempts }, leaseUntil: { lte: new Date() } },
      data: { state: "failed", failure: "worker_interrupted", finishedAt: new Date(), leaseToken: null, leaseUntil: null },
    });
    const [claim] = await this.db.$queryRaw<Array<{ id: string }>>`
      WITH next_job AS (
        SELECT id FROM resume_analysis_jobs
        WHERE attempts < ${maxAttempts} AND
          ((state = 'queued' AND available_at <= now()) OR (state = 'running' AND lease_until <= now()))
        ORDER BY available_at, id
        FOR UPDATE SKIP LOCKED LIMIT 1
      )
      UPDATE resume_analysis_jobs j
      SET state = 'running', attempts = attempts + 1, lease_token = ${leaseToken}::uuid,
        lease_until = now() + ${leaseSeconds}::int * interval '1 second'
      FROM next_job WHERE j.id = next_job.id RETURNING j.id`;
    if (!claim) return false;
    const job = await this.db.resumeAnalysisJob.findUnique({
      where: { id: claim.id, leaseToken },
      include: { resume: { select: { ...editorMetadata, extractedText: true,
        analysis: { select: { editVersion: true, generationVersion: true } } } } },
    });
    if (!job) return true;
    const where = { id: job.id, leaseToken, state: "running", leaseUntil: { gt: new Date() } };
    try {
      if (job.resume.builderDraft || isSavedVersion(job.resume) ||
          job.editVersion !== job.resume.analysis?.editVersion || job.generationVersion !== job.resume.analysis?.generationVersion) {
        await this.finish(where, "source_changed", false, job.attempts);
        return true;
      }
      const extraction = await this.analysis.extractQueued(job.provider, job.resume.extractedText);
      await this.db.$transaction(async (tx) => {
        // Fence the write with the currently held lease. A recovered worker cannot write late results.
        const held = await tx.resumeAnalysisJob.updateMany({
          where: { ...where, leaseUntil: { gt: new Date() } },
          data: { state: "succeeded", failure: null, finishedAt: new Date(), leaseToken: null, leaseUntil: null },
        });
        if (!held.count) return;
        const written = await tx.resumeAnalysis.updateMany({
          where: { resumeId: job.resumeId, editVersion: job.editVersion, generationVersion: job.generationVersion },
          data: { extraction, extractedAt: new Date(), generationVersion: { increment: 1 } },
        });
        if (!written.count) await tx.resumeAnalysisJob.update({
          where: { id: job.id }, data: { state: "failed", failure: "source_changed" },
        });
      });
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 500;
      const failure = status === 504 ? "provider_timeout" : status === 503 ? "provider_error" :
        status === 409 ? "provider_changed" : status === 422 ? "unusable_text" : "worker_interrupted";
      await this.finish({ ...where, leaseUntil: { gt: new Date() } }, failure, status >= 500, job.attempts);
    }
    return true;
  }

  private async finish(where: Prisma.ResumeAnalysisJobWhereInput, failure: Failure, retryable: boolean, attempts: number) {
    const retry = retryable && attempts < maxAttempts;
    await this.db.resumeAnalysisJob.updateMany({
      where, data: { state: retry ? "queued" : "failed", failure: retry ? null : failure,
        ...(retry ? { availableAt: new Date(Date.now() + 5_000 * attempts) } : { finishedAt: new Date() }),
        leaseToken: null, leaseUntil: null },
    });
  }

  async cleanup() {
    await this.db.$executeRaw`DELETE FROM rate_buckets WHERE key IN (
      SELECT key FROM rate_buckets WHERE expires_at <= now() ORDER BY expires_at LIMIT 2000 FOR UPDATE SKIP LOCKED
    ) AND expires_at <= now()`;
    await this.db.$executeRaw`DELETE FROM resume_analysis_jobs WHERE id IN (
      SELECT id FROM resume_analysis_jobs WHERE finished_at < now() - interval '7 days'
      ORDER BY finished_at LIMIT 1000 FOR UPDATE SKIP LOCKED
    )`;
  }
}

@Controller()
@UseGuards(SessionGuard)
@UseFilters(AnalysisRateFilter)
export class AnalysisJobsController {
  constructor(@Inject(AnalysisJobs) private readonly jobs: AnalysisJobs) {}

  @Post("resumes/:id/analysis/jobs")
  @HttpCode(202)
  @noStore
  @UseGuards(OriginGuard)
  @RateLimit("ai")
  enqueue(@Param("id") id: string, @Req() request: SessionRequest, @Body() body: unknown) {
    return this.jobs.enqueue(checked(id), request.candidate.id, body);
  }

  @Get("resumes/:id/analysis/jobs/latest")
  @noStore
  latest(@Param("id") id: string, @Req() request: SessionRequest) {
    return this.jobs.latest(checked(id), request.candidate.id);
  }

  @Get("analysis-jobs/:id")
  @noStore
  status(@Param("id") id: string, @Req() request: SessionRequest) {
    return this.jobs.status(checked(id), request.candidate.id);
  }
}
