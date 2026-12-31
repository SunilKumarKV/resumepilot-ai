import { liveAlternates, presentLiveJobs } from "../jobs/present-live-jobs.js";
import { withLiveSourceKind } from "../jobs/job-source-kind.js";
import {
  BadRequestException, Body, Controller, Get, Header, Inject, NotFoundException, Param, Patch, Post, Put, Query, Req, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";
import { campusJobInput } from "../jobs/job-input.js";
import { liveFilters, filteredCampusJobs, type LiveFilters } from "../jobs/live-filters.js";
import { detailFields } from "../jobs/jobs.module.js";
import { asCoordinator, campusJobWhere, placementId, utcDay } from "./access.js";

import { RateLimit } from "../accounts/attempt-limit.js";
import { effectiveProfile, jobFields, ownedResume } from "../matching/comparison.js";
import { scoreMatch } from "../matching/score.js";
import { SemanticSearch } from "../semantic/search.js";

const campusFields = {
  ...detailFields, status: true, workMode: true, employmentType: true, applicationUrl: true,
  postingDate: true, closingDate: true, provider: true, lastCheckedAt: true,
  cell: { select: { id: true, name: true } } } as const;
const liveCampusFields = () => ({ ...campusFields, alternates: liveAlternates() });
const statusInput = z.strictObject({ status: z.enum(["published", "closed", "archived"]) });
const page = z.string().regex(/^[1-9]\d{0,3}$/).transform(Number);
const limit = z.string().regex(/^(?:[1-9]|[1-4]\d|50)$/).transform(Number);
const pageInput = liveFilters.extend({ after: z.uuid().optional() });
const discoveryInput = pageInput.extend({
  page: page.optional(), limit: limit.optional(), sort: z.enum(["newest", "match"]).optional(), resumeId: z.uuid().optional(),
}).refine(({ sort, resumeId }) => sort !== "match" || Boolean(resumeId));
const missingJob = () => new NotFoundException("Campus listing not found.");

@Controller()
@UseGuards(SessionGuard)
export class CampusJobsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(SemanticSearch) private readonly semantic: SemanticSearch) {}

  @Get("campus-jobs")
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: SessionRequest) {
    return this.db.campusJob.findMany({
      where: { ...campusJobWhere(request.candidate.id), duplicateOfId: null }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: liveCampusFields(),
    }).then((jobs) => presentLiveJobs(this.db, jobs));
  }

  @Get("live-jobs")
  @Header("Cache-Control", "private, no-store")
  async discover(@Req() request: SessionRequest, @Query() query: unknown) {
    const { after, page, limit, sort, resumeId, ...filters } = validate(discoveryInput, query);
    if (after || (page === undefined && limit === undefined && sort === undefined)) return this.keyword(request.candidate.id, filters, after);
    const userId = request.candidate.id;
    const where = await filteredCampusJobs(this.db, userId, filters);
    const orderBy = [{ postingDate: { sort: "desc" as const, nulls: "last" as const } }, { id: "asc" as const }];
    const currentPage = page ?? 1;
    const size = limit ?? 12;
    const start = (currentPage - 1) * size;
    let rows;
    if (sort === "match" && resumeId) {
      const resume = await ownedResume(this.db, resumeId, userId);
      if (!resume || resume.archivedAt || resume.builderDraft) throw new NotFoundException("Reviewed resume not found.");
      const { profile } = effectiveProfile(resume.analysis);
      // Bound match scoring to the newest 2,000 eligible listings after filters.
      const candidates = await this.db.campusJob.findMany({ where, orderBy, take: 2_000, select: { id: true, ...jobFields } });
      const ids = candidates.map((job) => ({ id: job.id, score: scoreMatch(profile, job).unroundedScore ?? -1 }))
        .sort((left, right) => right.score - left.score).slice(start, start + size + 1).map(({ id }) => id);
      const details = await this.db.campusJob.findMany({ where: { ...where, id: { in: ids } }, select: liveCampusFields() });
      const byId = new Map(details.map((job) => [job.id, job]));
      rows = ids.flatMap((id) => byId.get(id) ?? []);
    } else {
      rows = await this.db.campusJob.findMany({ where, orderBy, skip: start, take: size + 1, select: liveCampusFields() });
    }
    return { listings: await presentLiveJobs(this.db, rows.slice(0, size)), next: null,
      nextPage: rows.length > size && currentPage < 9999 ? currentPage + 1 : null };
  }

  private async keyword(userId: string, filters: LiveFilters, after?: string) {
    const scope = await filteredCampusJobs(this.db, userId, filters);
    const size = 12;
    const rows = await this.db.campusJob.findMany({
      where: { ...scope, ...(after && { id: { gt: after } }) },
      orderBy: { id: "asc" }, take: size + 1, select: liveCampusFields(),
    });
    return { listings: await presentLiveJobs(this.db, rows.slice(0, size)), next: rows.length > size ? rows[size - 1].id : null };
  }

  @Get("live-jobs/hybrid")
  @RateLimit("ai")
  @Header("Cache-Control", "private, no-store")
  async hybrid(@Req() request: SessionRequest, @Query() query: unknown) {
    const { page, after, ...filters } = validate(pageInput.extend({
      page: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).optional(),
    }), query);
    const userId = request.candidate.id;
    const size = 12;
    const result = await this.semantic.withQuery(request.candidate.id, filters.q, async (tx, vector) => {
      const rows = await this.semantic.rank(tx, userId, filters, size + 1, ((page ?? 1) - 1) * size, vector);
      if (!rows) return null;
      const ids = rows.slice(0, size).map(({ id }) => id);
      const listings = await tx.campusJob.findMany({ where: { id: { in: ids } }, select: liveCampusFields() });
      const byId = new Map((await presentLiveJobs(tx, listings)).map((job) => [job.id, job]));
      return { mode: "hybrid", listings: ids.flatMap((id) => byId.get(id) ?? []), next: null,
        nextPage: rows.length > size && (page ?? 1) < 999 ? (page ?? 1) + 1 : null };
    });
    if (result) return result;
    const keyword = await this.keyword(userId, filters, after);
    return { ...keyword, mode: "keyword", nextPage: null };
  }

  @Get("live-jobs/status")
  @Header("Cache-Control", "private, no-store")
  async status(@Req() request: SessionRequest) {
    const source = { OR: [{ provider: { startsWith: "company:" } }, { provider: { startsWith: "Adzuna:" } }] };
    const orderBy = [{ completedAt: "desc" as const }, { id: "desc" as const }];
    const [successful, latest, visibleJob] = await Promise.all([
      this.db.jobSyncRun.findFirst({ where: { ...source, outcome: "complete" }, orderBy, select: { completedAt: true } }),
      this.db.jobSyncRun.findFirst({ where: { ...source, outcome: { in: ["complete", "partial", "failed"] } }, orderBy, select: { outcome: true } }),
      process.env.NODE_ENV === "production"
        ? this.db.campusJob.findFirst({ where: { ...campusJobWhere(request.candidate.id), duplicateOfId: null }, select: { id: true } })
        : undefined,
    ]);
    return {
      lastSuccessfulSyncAt: successful?.completedAt ?? null, checkedAt: new Date(),
      latestSyncIssue: latest?.outcome === "partial" || latest?.outcome === "failed" ? latest.outcome : null,
      ...(visibleJob !== undefined && { hasEligibleListings: Boolean(visibleJob) }),
    };
  }

  @Get("live-jobs/:id")
  @Header("Cache-Control", "private, no-store")
  async listing(@Req() request: SessionRequest, @Param("id") id: string) {
    if (!z.uuid().safeParse(id).success) throw missingJob();
    const job = await this.db.campusJob.findUnique({
      where: { id, ...campusJobWhere(request.candidate.id) }, select: liveCampusFields(),
    });
    if (!job) throw missingJob();
    const [listing] = await presentLiveJobs(this.db, [job]);
    return listing;
  }

  @Get("placement/cells/:cellId/jobs")
  @Header("Cache-Control", "private, no-store")
  manage(@Req() request: SessionRequest, @Param("cellId") cellId: string) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      await tx.campusJob.updateMany({
        where: { cellId, status: "published", closingDate: { lt: utcDay() } }, data: { status: "closed" },
      });
      return tx.campusJob.findMany({
        where: { cellId }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], select: campusFields,
      }).then((jobs) => jobs.map(withLiveSourceKind));
    });
  }

  @Post("placement/cells/:cellId/jobs")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  create(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Body() body: unknown) {
    return asCoordinator(this.db, cellId, request.candidate.id, (tx) => tx.campusJob.create({
      data: { ...validate(campusJobInput, body), cellId }, select: campusFields,
    }).then(withLiveSourceKind));
  }

  @Put("placement/cells/:cellId/jobs/:id")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  update(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Param("id") id: string, @Body() body: unknown) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const [job] = await tx.campusJob.updateManyAndReturn({
        where: { id: placementId(id), cellId }, data: validate(campusJobInput, body), select: campusFields,
      });
      if (!job) throw missingJob();
      return withLiveSourceKind(job);
    });
  }

  @Patch("placement/cells/:cellId/jobs/:id/status")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  setStatus(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Param("id") id: string, @Body() body: unknown) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const { status } = validate(statusInput, body);
      const where = { id: placementId(id), cellId };
      const current = await tx.campusJob.findUnique({ where, select: { closingDate: true } });
      if (!current) throw missingJob();
      if (status === "published" && current.closingDate && current.closingDate < utcDay()) {
        throw new BadRequestException("Set a current closing date before publishing.");
      }
      const [job] = await tx.campusJob.updateManyAndReturn({
        where, data: { status }, select: campusFields,
      });
      if (!job) throw missingJob();
      return withLiveSourceKind(job);
    });
  }
}
