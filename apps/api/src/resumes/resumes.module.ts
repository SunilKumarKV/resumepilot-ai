import { UploadScan, UploadScanModule } from "./document-scanner.js";
import { recordPrivacyEvent } from "../privacy/privacy-event.js";
import {
  Controller, Delete, Get, Header, HttpCode, Inject, InternalServerErrorException,
  Module, NotFoundException, Param, Post, Query, Req, UploadedFile, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { RateLimit } from "../accounts/attempt-limit.js";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { DocumentUpload, extractUploadedDocument, type UploadedDocument } from "./document-upload.js";
import { assessReadiness } from "./readiness.js";
import { checkReadability, detectContactFields } from "./readability.js";
import { UploadLimitInterceptor } from "./upload-limit.interceptor.js";

const metadata = { id: true, fileName: true, fileSize: true, format: true, createdAt: true } as const;
const resumeIdSchema = z.uuid();

function resumeId(value: string): string {
  if (!resumeIdSchema.safeParse(value).success) throw new NotFoundException("Resume not found.");
  return value;
}

function displayFileName(original: string): string {
  const name = original.split(/[\\/]/).at(-1)?.replace(/\p{C}/gu, "").trim() || "Resume.pdf";
  return [...name].slice(0, 255).join("");
}

@Controller("resumes")
@UseGuards(SessionGuard)
class ResumesController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService, @Inject(UploadScan) private readonly scan: UploadScan) {}

  @Post()
  @RateLimit("upload")
  @UseGuards(OriginGuard)
  @DocumentUpload()
  @Header("Cache-Control", "private, no-store")
  async upload(@Req() request: SessionRequest, @UploadedFile() file?: UploadedDocument) {
    const { format, extractedText, originalName, size } = await extractUploadedDocument(this.scan, file);

    try {
      return await this.database.resume.create({
        data: {
          userId: request.candidate.id,
          fileName: displayFileName(originalName),
          fileSize: size,
          extractedText,
          format,
        },
        select: metadata,
      });
    } catch {
      // Do not expose Prisma diagnostics that could contain extracted text.
      throw new InternalServerErrorException("The resume could not be saved. Try uploading it again.");
    }
  }

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list(@Req() request: SessionRequest, @Query("includeArchived") includeArchived?: string, @Query("includeDrafts") includeDrafts?: string) {
    const resumes = await this.database.resume.findMany({
      where: { userId: request.candidate.id, ...(includeArchived === "true" ? {} : { archivedAt: null }), ...(includeDrafts === "true" ? {} : { builderDraft: false }) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { ...metadata, sourceResumeId: true, archivedAt: true, builderDraft: true },
    });
    return resumes.map(({ sourceResumeId, archivedAt, builderDraft, ...resume }) => ({
      ...resume,
      ...(sourceResumeId && { sourceResumeId }),
      ...(archivedAt && { archivedAt }),
      ...(builderDraft && { builderDraft }),
    }));
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  async detail(@Req() request: SessionRequest, @Param("id") id: string) {
    const resume = await this.database.resume.findUnique({
      where: { id: resumeId(id), userId: request.candidate.id },
      select: { ...metadata, extractedText: true, sourceResumeId: true, tailoring: true, archivedAt: true },
    });
    if (!resume) throw new NotFoundException("Resume not found.");
    const readability = checkReadability(resume.extractedText);
    return {
      ...resume, readability, contactFields: detectContactFields(resume.extractedText),
      readiness: assessReadiness(resume.extractedText, readability, resume.format),
    };
  }

  @Post(":id/archive")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @Header("Cache-Control", "private, no-store")
  archive(@Req() request: SessionRequest, @Param("id") id: string) {
    return this.setArchive(request, id, new Date());
  }

  @Delete(":id/archive")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @Header("Cache-Control", "private, no-store")
  restore(@Req() request: SessionRequest, @Param("id") id: string) {
    return this.setArchive(request, id, null);
  }

  private async setArchive(request: SessionRequest, id: string, archivedAt: Date | null) {
    const where = { id: resumeId(id), userId: request.candidate.id };
    const result = await this.database.resume.updateMany({
      where: { ...where, archivedAt: archivedAt ? null : { not: null } },
      data: { archivedAt },
    });
    if (!result.count && !await this.database.resume.findUnique({ where, select: { id: true } })) {
      throw new NotFoundException("Resume not found.");
    }
  }

  @Delete(":id")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @Header("Cache-Control", "private, no-store")
  async remove(@Req() request: SessionRequest, @Param("id") id: string) {
    await this.database.$transaction(async (tx) => {
      const { count } = await tx.resume.deleteMany({ where: { id: resumeId(id), userId: request.candidate.id } });
      if (!count) throw new NotFoundException("Resume not found.");
      await recordPrivacyEvent(tx, request.candidate.id, "resume_deleted");
    });
  }
}

@Module({
  imports: [UploadScanModule, AccountsModule, DatabaseModule],
  controllers: [ResumesController],
  providers: [UploadLimitInterceptor],
})
export class ResumesModule {}
