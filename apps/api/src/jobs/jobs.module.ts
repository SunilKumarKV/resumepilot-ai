import {
  Body, Controller, Delete, Get, Header, HttpCode, Inject, Module,
  NotFoundException, Param, Post, Put, Req, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { jobInput } from "./job-input.js";

const uuid = z.uuid();
const listingFields = { id: true, title: true, company: true, location: true, minimumExperienceYears: true } as const;
const privateListing = { ...listingFields, practice: true } as const;
const contentFields = {
  title: true,
  description: true,
  company: true,
  location: true,
  requiredSkills: true,
  preferredSkills: true,
  minimumExperienceYears: true,
  experienceNote: true,
} as const;
export const detailFields = { id: true, ...contentFields, createdAt: true, updatedAt: true } as const;
const privateDetail = { ...detailFields, practice: true } as const;

function parseId(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException("Job description not found.");
  return value;
}

@Controller("jobs")
@UseGuards(SessionGuard)
class JobsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: SessionRequest) {
    return this.db.jobDescription.findMany({
      where: { userId: request.candidate.id },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: privateListing,
    });
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  async detail(@Req() request: SessionRequest, @Param("id") id: string) {
    const job = await this.db.jobDescription.findUnique({
      where: { id: parseId(id), userId: request.candidate.id },
      select: privateDetail,
    });
    if (!job) throw new NotFoundException("Job description not found.");
    return job;
  }

  @Post()
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  create(@Req() request: SessionRequest, @Body() body: unknown) {
    return this.db.jobDescription.create({
      data: { ...validate(jobInput, body), userId: request.candidate.id },
      select: privateDetail,
    });
  }

  @Put(":id")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async update(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const where = { id: parseId(id), userId: request.candidate.id };
    if (!await this.db.jobDescription.findUnique({ where, select: { id: true } })) {
      throw new NotFoundException("Job description not found.");
    }
    const [job] = await this.db.jobDescription.updateManyAndReturn({
      where,
      data: validate(jobInput, body),
      select: privateDetail,
    });
    if (!job) throw new NotFoundException("Job description not found.");
    return job;
  }

  @Delete(":id")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @Header("Cache-Control", "private, no-store")
  async remove(@Req() request: SessionRequest, @Param("id") id: string) {
    const { count } = await this.db.jobDescription.deleteMany({
      where: { id: parseId(id), userId: request.candidate.id },
    });
    if (!count) throw new NotFoundException("Job description not found.");
  }
}

@Controller("job-catalog")
@UseGuards(SessionGuard)
class JobCatalogController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list() {
    const jobs = await this.db.catalogJob.findMany({ orderBy: { title: "asc" }, select: listingFields });
    return jobs.map((job) => ({ ...job, sample: true }));
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  async detail(@Param("id") id: string) {
    const job = await this.db.catalogJob.findUnique({ where: { id: parseId(id) }, select: detailFields });
    if (!job) throw new NotFoundException("Sample job not found.");
    return { ...job, sample: true };
  }

  @Post(":id/copy")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async copy(@Req() request: SessionRequest, @Param("id") id: string) {
    const source = await this.db.catalogJob.findUnique({ where: { id: parseId(id) }, select: contentFields });
    if (!source) throw new NotFoundException("Sample job not found.");
    return this.db.jobDescription.create({
      data: { ...source, userId: request.candidate.id, practice: true },
      select: privateDetail,
    });
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [JobsController, JobCatalogController],
})
export class JobsModule {}
