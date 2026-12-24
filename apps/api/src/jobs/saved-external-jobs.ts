import { Body, Controller, Delete, Get, Header, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";

const savedInput = z.object({
  url: z.string().trim().max(2048).pipe(z.url({ protocol: /^https?$/ })).refine((input) => {
    const url = new URL(input);
    return !url.username && !url.password;
  }, "Use a URL without credentials."),
  title: z.string().trim().max(120).optional(),
  company: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(2000).optional(),
}).strict();

@Controller("saved-external-jobs")
@UseGuards(SessionGuard)
export class SavedExternalJobsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  @RateLimit("savedExternalJob")
  list(@Req() request: SessionRequest) {
    return this.db.savedExternalJob.findMany({
      where: { userId: request.candidate.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }

  @Post()
  @Header("Cache-Control", "private, no-store")
  @UseGuards(OriginGuard)
  @RateLimit("savedExternalJob")
  create(@Req() request: SessionRequest, @Body() body: unknown) {
    return this.db.savedExternalJob.create({ data: { ...validate(savedInput, body), userId: request.candidate.id } });
  }

  @Delete(":id")
  @UseGuards(OriginGuard)
  @RateLimit("savedExternalJob")
  async remove(@Req() request: SessionRequest, @Param("id", ParseUUIDPipe) id: string) {
    const deleted = await this.db.savedExternalJob.deleteMany({ where: { id, userId: request.candidate.id } });
    if (!deleted.count) throw new NotFoundException("Saved job link not found.");
    return { removed: true };
  }
}
