import { canActOnFreshness, listingFreshness } from "../jobs/listing-freshness.js";
import { productionApplicationVisibility } from "../jobs/production-visibility.js";
import { showPracticeJobs } from "../jobs/job-source-kind.js";
import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Inject,
  Module, NotFoundException, Param, Patch, Post, Req, UseGuards,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { campusJobWhere, liveJobAudience, utcDay } from "../placement/access.js";
import { interviewInstant } from "./interview-time.js";
import { serial } from "../job-alerts/worker.js";
import { ApplicationOutcome, ApplicationStage } from "../generated/prisma/enums.js";

const select = {
  id: true, jobTitle: true, company: true, sample: true, campusName: true, externalSource: true, stage: true, outcome: true,
  interviewAt: true, interviewTimezone: true, interviewNotes: true,
  campusJobId: true, resumeSelected: true, resume: { select: { id: true, fileName: true, createdAt: true, sourceResumeId: true } },
  createdAt: true, updatedAt: true,
} as const;
const createInput = z.strictObject({
  jobId: z.uuid(), jobSource: z.enum(["private", "sample", "campus"]), requestId: z.uuid(),
  resumeId: z.uuid().optional(),
});
const updateInput = z.strictObject({
  stage: z.enum(ApplicationStage).optional(),
  resumeId: z.uuid().nullable().optional(),
  outcome: z.enum(ApplicationOutcome).nullable().optional(),
  interview: z.strictObject({
    local: z.string().length(16), timezone: z.string().trim().min(1).max(80), notes: z.string().trim().max(2000)
      .refine((value) => !value.includes("\0")),
  }).nullable().optional(),
}).refine((value) => value.stage !== undefined || value.resumeId !== undefined ||
  value.outcome !== undefined || value.interview !== undefined);
const applicationMissing = () => new NotFoundException("Application not found.");
const resumeMissing = () => new NotFoundException("Resume unavailable. Choose another resume.");

function applicationId(value: string) {
  if (!z.uuid().safeParse(value).success) throw applicationMissing();
  return value;
}

async function requireResume(db: Prisma.TransactionClient, id: string | null | undefined, userId: string, reviewed: boolean) {
  if (id && !await db.resume.findUnique({
    where: { id, userId, builderDraft: false, ...(reviewed && { analysis: { is: { OR: [
      { extraction: { not: Prisma.AnyNull } }, { edits: { not: Prisma.AnyNull } },
    ] } } }) },
    select: { id: true },
  })) throw resumeMissing();
}

type TrackedApplication = Prisma.ApplicationGetPayload<{ select: typeof select }>;

async function currentListings(db: Prisma.TransactionClient, userId: string, applications: TrackedApplication[]) {
  const ids = applications.flatMap(({ campusJobId }) => campusJobId ? [campusJobId] : []);
  const jobs = ids.length ? await db.campusJob.findMany({
    where: { id: { in: ids }, status: { in: ["published", "closed", "archived"] }, ...liveJobAudience(userId) },
    select: { id: true, status: true, closingDate: true, applicationUrl: true, provider: true, cell: { select: { id: true } }, lastCheckedAt: true },
  }) : [];
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const now = new Date();
  const today = utcDay(now);
  return applications.map(({ campusJobId, ...application }) => {
    const job = campusJobId ? byId.get(campusJobId) : undefined;
    if (!job) return { ...application, liveListing: null };
    const open = job.status === "published" && (!job.closingDate || job.closingDate >= today);
    const freshness = listingFreshness(job, now);
    return { ...application, liveListing: {
      id: job.id, availability: open ? "open" : "closed",
      closingDate: job.closingDate, lastCheckedAt: job.lastCheckedAt, freshness,
      applicationUrl: open && canActOnFreshness(freshness) ? job.applicationUrl : null,
      ...(open ? {} : { sourceUrl: job.applicationUrl }),
    } };
  });
}

@Controller("applications")
@UseGuards(SessionGuard)
class ApplicationsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: SessionRequest) {
    const userId = request.candidate.id;
    return this.db.$transaction(async (tx) => currentListings(tx, userId, await tx.application.findMany({
      where: { userId, ...productionApplicationVisibility() }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], select,
    })), { isolationLevel: "RepeatableRead" });
  }

  @Get(":id/history")
  @Header("Cache-Control", "private, no-store")
  async history(@Req() request: SessionRequest, @Param("id") id: string) {
    const application = await this.db.application.findUnique({
      where: { id: applicationId(id), userId: request.candidate.id, ...productionApplicationVisibility() },
      select: { events: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
        select: { id: true, kind: true, details: true, createdAt: true } } },
    });
    if (!application) throw applicationMissing();
    return application.events;
  }

  @Post()
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async create(@Req() request: SessionRequest, @Body() body: unknown) {
    const input = createInput.safeParse(body);
    if (!input.success) throw new BadRequestException("Select a saved, campus, or practice job to track.");
    const { jobId, jobSource, requestId, resumeId } = input.data;
    const userId = request.candidate.id;
    const requestFingerprint = createHash("sha256").update(JSON.stringify([jobId, jobSource, resumeId])).digest("hex");

    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.$transaction(async (transaction) => {
          const previous = await transaction.application.findUnique({
            where: { userId_requestId: { userId, requestId } }, select: { id: true, requestFingerprint: true },
          });
          if (previous) {
            if (!await transaction.application.findUnique({ where: { id: previous.id, ...productionApplicationVisibility() }, select: { id: true } })) {
              throw applicationMissing();
            }
            if (previous.requestFingerprint !== requestFingerprint) {
              throw new ConflictException("This tracking request was used for a different selection.");
            }
            return { id: previous.id };
          }

          const jobFields = { title: true, company: true } as const;
          const campus = jobSource === "campus" ? await transaction.campusJob.findUnique({
            where: { id: jobId, ...campusJobWhere(userId) }, select: { ...jobFields, provider: true, cell: { select: { name: true } } },
          }) : null;
          const job = jobSource === "campus" ? campus
            : jobSource === "sample" ? (showPracticeJobs() ? await transaction.catalogJob.findUnique({ where: { id: jobId }, select: jobFields }) : null)
              : await transaction.jobDescription.findUnique({ where: { id: jobId, userId, ...(!showPracticeJobs() && { practice: false }) }, select: { ...jobFields, practice: true } });
          if (!job) throw new NotFoundException("Job not found.");
          const sample = jobSource === "sample" || ("practice" in job && job.practice === true);
          const campusName = campus?.cell?.name ?? null;
          await requireResume(transaction, resumeId, userId, Boolean(campus));
          return transaction.application.create({
            data: { userId, jobTitle: job.title, company: job.company, sample, campusName, externalSource: campus?.provider, requestId, requestFingerprint,
              campusJobId: campus ? jobId : undefined, resumeId, resumeSelected: Boolean(resumeId) },
            select: { id: true },
          });
        }, { isolationLevel: "RepeatableRead" });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === "P2003") throw resumeMissing();
          if (attempt < 2 && (error.code === "P2002" || error.code === "P2034")) continue;
        }
        throw error;
      }
    }
  }

  @Patch(":id")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async update(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const input = updateInput.safeParse(body);
    if (!input.success) throw new BadRequestException("Check the stage, resume, outcome, or interview details.");
    const { stage, resumeId, outcome, interview } = input.data;
    const interviewAt = interview ? interviewInstant(interview.local, interview.timezone) : null;
    const interviewTimezone = interview?.timezone ?? null;
    const interviewNotes = interview?.notes || null;
    const userId = request.candidate.id;
    const where = { id: applicationId(id), userId, ...productionApplicationVisibility() };
    try {
      return await serial(this.db, async (transaction) => {
        const application = await transaction.application.findUnique({ where, select: {
          stage: true, outcome: true, campusJobId: true, campusName: true, externalSource: true, resumeId: true,
          interviewAt: true, interviewTimezone: true, interviewNotes: true,
        } });
        if (!application) throw applicationMissing();
        await requireResume(transaction, resumeId, userId, Boolean(application.campusJobId || application.campusName || application.externalSource));
        const events: Array<{ kind: string; details: Prisma.InputJsonObject }> = [];
        if (stage !== undefined && stage !== application.stage) {
          events.push({ kind: "stage", details: { from: application.stage, to: stage } });
        }
        if (resumeId !== undefined && resumeId !== application.resumeId) {
          events.push({ kind: "resume", details: { changed: true } });
        }
        if (outcome !== undefined && outcome !== application.outcome) {
          events.push({ kind: "outcome", details: { from: application.outcome, to: outcome } });
        }
        if (interview !== undefined && (
          interviewAt?.getTime() !== application.interviewAt?.getTime() ||
          interviewTimezone !== application.interviewTimezone || interviewNotes !== application.interviewNotes
        )) {
          events.push({ kind: "interview", details: { from: application.interviewAt?.toISOString() ?? null,
            to: interviewAt?.toISOString() ?? null, timezone: interviewTimezone } });
          if (interviewAt?.getTime() !== application.interviewAt?.getTime()) {
            await transaction.accountNotice.deleteMany({ where: { applicationId: where.id } });
          }
        }
        const updated = await transaction.application.update({
          where,
          data: { stage, outcome, ...(interview === undefined ? {} : { interviewAt, interviewTimezone, interviewNotes }),
            ...(events.length ? { events: { create: events } } : {}), ...(resumeId === undefined ? {} : { resumeId, resumeSelected: Boolean(resumeId) }) },
          select,
        });
        const [result] = await currentListings(transaction, userId, [updated]);
        return result;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2025") throw applicationMissing();
        if (error.code === "P2003") throw resumeMissing();
      }
      throw error;
    }
  }

  @Delete(":id")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  @HttpCode(204)
  async remove(@Req() request: SessionRequest, @Param("id") id: string) {
    const { count } = await this.db.application.deleteMany({ where: { id: applicationId(id), userId: request.candidate.id, ...productionApplicationVisibility() } });
    if (!count) throw applicationMissing();
  }
}

@Module({ imports: [AccountsModule, DatabaseModule], controllers: [ApplicationsController] })
export class ApplicationsModule {}
