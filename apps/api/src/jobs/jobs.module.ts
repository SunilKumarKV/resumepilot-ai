import { showPracticeJobs } from "../jobs/job-source-kind.js";
import { UploadScan, UploadScanModule } from "../resumes/document-scanner.js";
import {
  Body, Controller, Delete, Get, Header, HttpCode, Inject, Module,
  NotFoundException, Param, Post, Put, Req, UploadedFile, UseFilters, UseGuards, UnprocessableEntityException,
} from "@nestjs/common";
import { z } from "zod";
import { AnalysisModule } from "../analysis/analysis.module.js";
import { AnalysisService } from "../analysis/analysis.service.js";
import { AnalysisRateFilter, RateLimit } from "../accounts/attempt-limit.js";
import { DocumentUpload, extractUploadedDocument, type UploadedDocument } from "../resumes/document-upload.js";
import { UploadLimitInterceptor } from "../resumes/upload-limit.interceptor.js";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { privateJobInput, stripJobControls } from "./job-input.js";

import { JobUrlImportController } from "./job-url-import.js";
import { CompanySuggestionsController } from "./company-suggestions.js";
import { SavedExternalJobsController } from "./saved-external-jobs.js";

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
const privateDetail = { ...detailFields, practice: true, requirements: true, originalUrl: true, importedFromUrl: true } as const;

function parseId(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException("Job description not found.");
  return value;
}

function privateJobFields(body: unknown, existing?: { importedFromUrl: boolean; originalUrl: string | null }) {
  const input = validate(privateJobInput, body);
  if (!input.importedFromUrl && !existing?.importedFromUrl) return input;
  const url = input.originalUrl === undefined ? existing?.originalUrl : input.originalUrl;
  if (!url || !z.url({ protocol: /^https$/ }).safeParse(url).success || input.description.length > 600) {
    throw new UnprocessableEntityException("Imported jobs need an HTTPS link and an excerpt of at most 600 characters.");
  }
  return { ...input, importedFromUrl: true };
}

@Controller("jobs")
@UseGuards(SessionGuard)
class JobsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AnalysisService) private readonly analysis: AnalysisService, @Inject(UploadScan) private readonly scan: UploadScan) {}

  @Get("intake")
  @Header("Cache-Control", "private, no-store")
  intakeProvider() {
    return { provider: this.analysis.jobAnalysisProvider() };
  }

  @Post("extract-document")
  @UseGuards(OriginGuard)
  @RateLimit("upload")
  @DocumentUpload()
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async extractDocument(@UploadedFile() file?: UploadedDocument) {
    const { extractedText, format } = await extractUploadedDocument(this.scan, file);
    if (extractedText.length > 20_000) {
      throw new UnprocessableEntityException("The job description exceeds 20,000 characters. Shorten the document or paste the relevant sections.");
    }
    return { description: extractedText, format };
  }

  @Post("analyze")
  @UseGuards(OriginGuard)
  @UseFilters(AnalysisRateFilter)
  @RateLimit("ai")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  analyze(@Req() request: SessionRequest, @Body() body: unknown) {
    const input = body && typeof body === "object" && "description" in body &&
      typeof body.description === "string" && body.description.length <= 20_000
      ? { ...body, description: stripJobControls(body.description) } : body;
    return this.analysis.analyzeJob(request.candidate.id, input);
  }

  @Get()
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: SessionRequest) {
    return this.db.jobDescription.findMany({
      where: { userId: request.candidate.id, ...(!showPracticeJobs() && { practice: false }) },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: privateListing,
    });
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  async detail(@Req() request: SessionRequest, @Param("id") id: string) {
    const job = await this.db.jobDescription.findUnique({
      where: { id: parseId(id), userId: request.candidate.id, ...(!showPracticeJobs() && { practice: false }) },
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
      data: { ...privateJobFields(body), userId: request.candidate.id },
      select: privateDetail,
    });
  }

  @Put(":id")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async update(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const where = { id: parseId(id), userId: request.candidate.id, ...(!showPracticeJobs() && { practice: false }) };
    const existing = await this.db.jobDescription.findUnique({ where, select: { importedFromUrl: true, originalUrl: true } });
    if (!existing) {
      throw new NotFoundException("Job description not found.");
    }
    const [job] = await this.db.jobDescription.updateManyAndReturn({
      where,
      data: privateJobFields(body, existing),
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
      where: { id: parseId(id), userId: request.candidate.id, ...(!showPracticeJobs() && { practice: false }) },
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
    if (!showPracticeJobs()) return [];
    const jobs = await this.db.catalogJob.findMany({ orderBy: { title: "asc" }, select: listingFields });
    return jobs.map((job) => ({ ...job, sample: true, sourceKind: "practice" as const }));
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  async detail(@Param("id") id: string) {
    if (!showPracticeJobs()) throw new NotFoundException("Sample job not found.");
    const job = await this.db.catalogJob.findUnique({ where: { id: parseId(id) }, select: detailFields });
    if (!job) throw new NotFoundException("Sample job not found.");
    return { ...job, sample: true, sourceKind: "practice" as const };
  }

  @Post(":id/copy")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async copy(@Req() request: SessionRequest, @Param("id") id: string) {
    if (!showPracticeJobs()) throw new NotFoundException("Sample job not found.");
    const source = await this.db.catalogJob.findUnique({ where: { id: parseId(id) }, select: contentFields });
    if (!source) throw new NotFoundException("Sample job not found.");
    return this.db.jobDescription.create({
      data: { ...source, userId: request.candidate.id, practice: true },
      select: privateDetail,
    });
  }
}

@Module({
  imports: [UploadScanModule, AccountsModule, DatabaseModule, AnalysisModule],
  providers: [UploadLimitInterceptor],
  controllers: [JobUrlImportController, JobsController, JobCatalogController, SavedExternalJobsController, CompanySuggestionsController],
})
export class JobsModule {}
