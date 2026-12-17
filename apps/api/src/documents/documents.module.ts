import {
  Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Inject, Module,
  NotFoundException, Param, Patch, Post, Req, StreamableFile, UseFilters, UseGuards,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { AnalysisRateFilter, RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { AnalysisModule } from "../analysis/analysis.module.js";
import { AnalysisService } from "../analysis/analysis.service.js";
import { review, sections } from "../analysis/schema.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { renderTextPdf } from "../history/report-pdf.js";
import { checkReadability } from "../resumes/readability.js";
import { assessReadiness } from "../resumes/readiness.js";
import { editorContent, type EditorContent, editorText, editorUpdate, letterEdit, sectionNames } from "./document-input.js";

function checkedId(value: string) {
  if (!z.uuid().safeParse(value).success) throw new NotFoundException("Document not found.");
  return value;
}
const privateResponse = Header("Cache-Control", "private, no-store");
const attachment = (bytes: Buffer, name: string) => new StreamableFile(bytes, {
  type: "application/pdf", disposition: `attachment; filename="${name}.pdf"`,
});

@Controller("cover-letters")
@UseGuards(SessionGuard)
@UseFilters(AnalysisRateFilter)
class CoverLettersController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AnalysisService) private readonly analysis: AnalysisService) {}

  @Get()
  @privateResponse
  list(@Req() request: SessionRequest) {
    return this.db.coverLetter.findMany({ where: { userId: request.candidate.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100 });
  }

  @Post()
  @RateLimit("ai")
  @UseGuards(OriginGuard)
  @privateResponse
  generate(@Req() request: SessionRequest, @Body() body: unknown) {
    return this.analysis.generateLetter(request.candidate.id, body);
  }

  @Patch(":id")
  @UseGuards(OriginGuard)
  @privateResponse
  async save(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const data = validate(letterEdit, body);
    const result = await this.db.coverLetter.updateManyAndReturn({ where: { id: checkedId(id), userId: request.candidate.id }, data });
    if (!result.length) throw new NotFoundException("Letter not found.");
    return result[0];
  }

  @Delete(":id")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @privateResponse
  async remove(@Req() request: SessionRequest, @Param("id") id: string) {
    const { count } = await this.db.coverLetter.deleteMany({ where: { id: checkedId(id), userId: request.candidate.id } });
    if (!count) throw new NotFoundException("Letter not found.");
  }

  @Get(":id/pdf")
  @privateResponse
  async pdf(@Req() request: SessionRequest, @Param("id") id: string) {
    const letter = await this.db.coverLetter.findUnique({ where: { id: checkedId(id), userId: request.candidate.id } });
    if (!letter) throw new NotFoundException("Letter not found.");
    return attachment(await renderTextPdf("Cover letter", letter.body), "resumepilot-cover-letter");
  }
}

@Controller("resume-editor")
@UseGuards(SessionGuard)
class ResumeEditorController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async load(id: string, userId: string) {
    const resume = await this.db.resume.findUnique({ where: { id: checkedId(id), userId }, include: { analysis: true } });
    if (!resume) throw new NotFoundException("Resume not found.");
    const { profile } = review(resume.analysis?.extraction, resume.analysis?.edits);
    const fallback = {
      title: resume.fileName.replace(/\.pdf$/i, "").slice(0, 120) || "Resume",
      sections: Object.fromEntries(sections.map((section) => [section, profile[section].slice(0, 24).map((entry) => ({
        name: entry.name, details: entry.details, bullets: ("approvedBullets" in entry ? entry.approvedBullets : undefined) ?? [],
      }))])),
    };
    return { resume, content: editorContent.parse(resume.editorDraft ?? fallback) };
  }

  private result(content: EditorContent, revision: number) {
    const text = editorText(content);
    return { ...content, revision, readiness: assessReadiness(text, checkReadability(text)) };
  }

  @Get(":id")
  @privateResponse
  async get(@Req() request: SessionRequest, @Param("id") id: string) {
    const { resume, content } = await this.load(id, request.candidate.id);
    const rootId = resume.sourceResumeId ?? resume.id;
    const versions = await this.db.resume.findMany({
      where: { userId: request.candidate.id, OR: [{ id: rootId }, { sourceResumeId: rootId }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
      select: { id: true, fileName: true, createdAt: true },
    });
    return { ...this.result(content, resume.editorRevision), versions };
  }

  @Patch(":id")
  @UseGuards(OriginGuard)
  @privateResponse
  async save(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const { revision, ...content } = validate(editorUpdate, body);
    const updated = await this.db.resume.updateMany({
      where: { id: checkedId(id), userId: request.candidate.id, editorRevision: revision },
      data: { editorDraft: content, editorRevision: { increment: 1 } },
    });
    if (!updated.count) {
      await this.load(id, request.candidate.id);
      throw new ConflictException("The draft changed in another tab. Reload before editing.");
    }
    return this.result(content, revision + 1);
  }

  @Post(":id/versions")
  @UseGuards(OriginGuard)
  @privateResponse
  async createVersion(@Req() request: SessionRequest, @Param("id") id: string) {
    const { resume, content } = await this.load(id, request.candidate.id);
    const text = editorText(content);
    const edits = Object.fromEntries(sections.map((section) => [section, {
      hidden: [], entries: content.sections[section].map(({ name, details, bullets }) => ({
        id: randomUUID(), name, details: details ?? bullets[0]?.slice(0, 180) ?? null,
        ...(section === "projects" && { approvedBullets: bullets }),
      })),
    }]));
    return this.db.resume.create({
      data: { userId: request.candidate.id, sourceResumeId: resume.sourceResumeId ?? id, fileName: `${content.title}.pdf`,
        fileSize: Buffer.byteLength(text), extractedText: text, editorDraft: content, analysis: { create: { edits } } },
      select: { id: true, fileName: true, createdAt: true },
    });
  }

  @Get(":id/pdf")
  @privateResponse
  async pdf(@Req() request: SessionRequest, @Param("id") id: string) {
    const { content } = await this.load(id, request.candidate.id);
    return attachment(await renderTextPdf(content.title, editorText(content), Object.values(sectionNames)), "resumepilot-resume");
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule, AnalysisModule],
  controllers: [CoverLettersController, ResumeEditorController],
})
export class DocumentsModule {}
