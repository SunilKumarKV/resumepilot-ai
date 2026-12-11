import {
  Body, Controller, Get, Header, Inject, NotFoundException, Param, Patch, Post, Put, Req, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";
import { jobInput } from "../jobs/job-input.js";
import { detailFields } from "../jobs/jobs.module.js";
import { asCoordinator, campusJobWhere, placementId } from "./access.js";

const campusFields = { ...detailFields, status: true, cell: { select: { id: true, name: true } } } as const;
const statusInput = z.strictObject({ status: z.enum(["published", "archived"]) });
const missingJob = () => new NotFoundException("Campus listing not found.");

@Controller()
@UseGuards(SessionGuard)
export class CampusJobsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get("campus-jobs")
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: SessionRequest) {
    return this.db.campusJob.findMany({
      where: campusJobWhere(request.candidate.id), orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: campusFields,
    });
  }

  @Get("placement/cells/:cellId/jobs")
  @Header("Cache-Control", "private, no-store")
  manage(@Req() request: SessionRequest, @Param("cellId") cellId: string) {
    return asCoordinator(this.db, cellId, request.candidate.id, (tx) => tx.campusJob.findMany({
      where: { cellId }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], select: campusFields,
    }));
  }

  @Post("placement/cells/:cellId/jobs")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  create(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Body() body: unknown) {
    return asCoordinator(this.db, cellId, request.candidate.id, (tx) => tx.campusJob.create({
      data: { ...validate(jobInput, body), cellId }, select: campusFields,
    }));
  }

  @Put("placement/cells/:cellId/jobs/:id")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  update(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Param("id") id: string, @Body() body: unknown) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const [job] = await tx.campusJob.updateManyAndReturn({
        where: { id: placementId(id), cellId }, data: validate(jobInput, body), select: campusFields,
      });
      if (!job) throw missingJob();
      return job;
    });
  }

  @Patch("placement/cells/:cellId/jobs/:id/status")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  setStatus(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Param("id") id: string, @Body() body: unknown) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const [job] = await tx.campusJob.updateManyAndReturn({
        where: { id: placementId(id), cellId }, data: validate(statusInput, body), select: campusFields,
      });
      if (!job) throw missingJob();
      return job;
    });
  }
}
