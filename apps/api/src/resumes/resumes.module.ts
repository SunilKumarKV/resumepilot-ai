import {
  BadRequestException, Controller, Delete, Get, Header, HttpCode, Inject, InternalServerErrorException,
  Module, NotFoundException, Param, PayloadTooLargeException, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { z } from "zod";
import { RateLimit } from "../accounts/attempt-limit.js";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { extractDocx } from "./extract-docx.js";
import { extractPdf } from "./extract-pdf.js";
import { assessReadiness } from "./readiness.js";
import { checkReadability, detectContactFields } from "./readability.js";
import { UploadLimitInterceptor } from "./upload-limit.interceptor.js";

const maxFileSize = 5 * 1024 * 1024;
const metadata = { id: true, fileName: true, fileSize: true, format: true, createdAt: true } as const;
type UploadedResume = { buffer: Buffer; originalname: string; size: number };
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
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Post()
  @RateLimit("upload")
  @UseGuards(OriginGuard)
  @UseInterceptors(
    UploadLimitInterceptor,
    FileInterceptor("file", {
      defParamCharset: "utf8",
      limits: { fileSize: maxFileSize + 1, files: 1, fields: 0, parts: 2 },
    }),
  )
  @Header("Cache-Control", "private, no-store")
  async upload(@Req() request: SessionRequest, @UploadedFile() file?: UploadedResume) {
    if (!file) throw new BadRequestException("Choose one PDF or DOCX to upload in the file field.");
    let extractedText: string;
    let format: "pdf" | "docx";
    try {
      if (file.size > maxFileSize) throw new PayloadTooLargeException();
      const extension = /\.(pdf|docx)$/iu.exec(file.originalname)?.[1].toLowerCase();
      if (extension !== "pdf" && extension !== "docx") {
        throw new BadRequestException({ code: "unsupported_resume_format", message: "Choose a .pdf or .docx file. Convert older .doc files to .docx first." });
      }
      format = extension;
      extractedText = await (format === "docx" ? extractDocx(file.buffer) : extractPdf(file.buffer));
    } finally {
      file.buffer.fill(0);
    }

    try {
      return await this.database.resume.create({
        data: {
          userId: request.candidate.id,
          fileName: displayFileName(file.originalname),
          fileSize: file.size,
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
  async list(@Req() request: SessionRequest, @Query("includeArchived") includeArchived?: string) {
    const resumes = await this.database.resume.findMany({
      where: { userId: request.candidate.id, ...(includeArchived === "true" ? {} : { archivedAt: null }) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { ...metadata, sourceResumeId: true, archivedAt: true },
    });
    return resumes.map(({ sourceResumeId, archivedAt, ...resume }) => ({
      ...resume,
      ...(sourceResumeId && { sourceResumeId }),
      ...(archivedAt && { archivedAt }),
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
    const { count } = await this.database.resume.deleteMany({
      where: { id: resumeId(id), userId: request.candidate.id },
    });
    if (!count) throw new NotFoundException("Resume not found.");
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [ResumesController],
  providers: [UploadLimitInterceptor],
})
export class ResumesModule {}
