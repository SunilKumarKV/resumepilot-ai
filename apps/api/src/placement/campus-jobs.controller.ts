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
import { SemanticSearch } from "../semantic/search.js";

const campusFields = {
  ...detailFields, status: true, workMode: true, employmentType: true, applicationUrl: true,
  postingDate: true, closingDate: true, provider: true,
  cell: { select: { id: true, name: true } } } as const;
const liveCampusFields = {
  ...campusFields,
  alternates: {
    where: { status: "published" as const, cellId: null, applicationUrl: { not: null } },
    select: { provider: true, applicationUrl: true }, orderBy: { id: "asc" as const }, take: 10,
  },
} as const;
const statusInput = z.strictObject({ status: z.enum(["published", "closed", "archived"]) });
const pageInput = liveFilters.extend({ after: z.uuid().optional() });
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
      select: liveCampusFields,
    }).then((jobs) => jobs.map(withLiveSourceKind));
  }

  @Get("live-jobs")
  @Header("Cache-Control", "private, no-store")
  async discover(@Req() request: SessionRequest, @Query() query: unknown) {
    const { after, ...filters } = validate(pageInput, query);
    return this.keyword(request.candidate.id, filters, after);
  }

  private async keyword(userId: string, filters: LiveFilters, after?: string) {
    const scope = await filteredCampusJobs(this.db, userId, filters);
    const size = 12;
    const rows = await this.db.campusJob.findMany({
      where: { ...scope, ...(after && { id: { gt: after } }) },
      orderBy: { id: "asc" }, take: size + 1, select: liveCampusFields,
    });
    return { listings: rows.slice(0, size).map(withLiveSourceKind), next: rows.length > size ? rows[size - 1].id : null };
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
      const listings = await tx.campusJob.findMany({ where: { id: { in: ids } }, select: liveCampusFields });
      const byId = new Map(listings.map((job) => [job.id, withLiveSourceKind(job)]));
      return { mode: "hybrid", listings: ids.flatMap((id) => byId.get(id) ?? []), next: null,
        nextPage: rows.length > size && (page ?? 1) < 999 ? (page ?? 1) + 1 : null };
    });
    if (result) return result;
    const keyword = await this.keyword(userId, filters, after);
    return { ...keyword, mode: "keyword", nextPage: null };
  }

  @Get("live-jobs/:id")
  @Header("Cache-Control", "private, no-store")
  async listing(@Req() request: SessionRequest, @Param("id") id: string) {
    if (!z.uuid().safeParse(id).success) throw missingJob();
    const job = await this.db.campusJob.findUnique({
      where: { id, ...campusJobWhere(request.candidate.id) }, select: liveCampusFields,
    });
    if (!job) throw missingJob();
    return withLiveSourceKind(job);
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
