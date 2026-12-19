import {
  BadRequestException, Body, ConflictException, Controller, Get, Header, Inject, NotFoundException,
  Param, Patch, Post, Req, StreamableFile, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { sections } from "../analysis/schema.js";
import { DatabaseService } from "../database/database.module.js";
import type { Prisma } from "../generated/prisma/client.js";
import { hasReviewedProfile } from "../matching/comparison.js";
import { assessReadiness } from "../resumes/readiness.js";
import { editorContent, editorMetadata, type EditorContent, editorText, editorUpdate, isSavedVersion, newDraftInput, publishInput } from "./document-input.js";
import { createResumeSnapshot, editorFromProfile, resumeEditorContent } from "./resume-snapshot.js";
import { renderResumeDocx, renderResumePdf } from "./resume-export.js";

const privateResponse = Header("Cache-Control", "private, no-store");
const metadata = { id: true, fileName: true, createdAt: true } as const;
const wordMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const stale = () => new ConflictException("The draft changed in another tab. Reload before editing.");

function checkedId(value: string) {
  if (!z.uuid().safeParse(value).success) throw new NotFoundException("Resume not found.");
  return value;
}
@Controller("resume-editor")
@UseGuards(SessionGuard)
export class ResumeEditorController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async load(id: string, userId: string, db: Prisma.TransactionClient = this.db) {
    const resume = await db.resume.findUnique({ where: { id: checkedId(id), userId }, include: { analysis: true } });
    if (!resume) throw new NotFoundException("Resume not found.");
    return resume;
  }

  private result(content: EditorContent, revision: number) {
    return { ...content, revision, readiness: assessReadiness(editorText(content)) };
  }

  @Get()
  @privateResponse
  async list(@Req() { candidate }: SessionRequest) {
    const resumes = await this.db.resume.findMany({
      where: { userId: candidate.id, archivedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
      select: { ...metadata, ...editorMetadata, analysis: { select: { extraction: true, edits: true } } },
    });
    return resumes.map((resume) => ({
      id: resume.id, fileName: resume.fileName, createdAt: resume.createdAt,
      immutable: isSavedVersion(resume), canImport: !resume.builderDraft && hasReviewedProfile(resume.analysis),
      canDuplicate: Boolean(resume.editorSnapshot || resume.editorDraft || hasReviewedProfile(resume.analysis)),
    }));
  }

  @Post()
  @UseGuards(OriginGuard)
  @privateResponse
  async createDraft(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = validate(newDraftInput, body);
    let content: EditorContent;
    if (input.action === "blank") {
      content = editorContent.parse({ title: "Untitled resume", sections: Object.fromEntries(sections.map((section) => [section, []])) });
    } else {
      const source = await this.load(input.sourceId, candidate.id);
      const usingReviewedProfile = input.action === "import" || !(source.editorSnapshot || source.editorDraft);
      if (usingReviewedProfile && !hasReviewedProfile(source.analysis)) {
        throw new BadRequestException("Review the uploaded resume profile before importing it.");
      }
      content = input.action === "import" ? editorFromProfile(source) : resumeEditorContent(source);
    }
    return this.db.resume.create({
      data: { userId: candidate.id, fileName: `${content.title}.pdf`, extractedText: "", fileSize: 0, editorDraft: content, builderDraft: true },
      select: metadata,
    });
  }

  @Get(":id")
  @privateResponse
  async get(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    const resume = await this.load(id, candidate.id);
    const rootId = resume.sourceResumeId ?? resume.id;
    const history = await this.db.resume.findMany({
      where: { userId: candidate.id, OR: [{ id: rootId }, { sourceResumeId: rootId }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
      select: { ...metadata, ...editorMetadata, archivedAt: true },
    });
    return { ...this.result(resumeEditorContent(resume), resume.editorRevision), rootId, immutable: isSavedVersion(resume),
      versions: history.map((version) => ({
        id: version.id, fileName: version.fileName, createdAt: version.createdAt,
        immutable: isSavedVersion(version), archived: Boolean(version.archivedAt),
      })),
    };
  }

  @Patch(":id")
  @UseGuards(OriginGuard)
  @privateResponse
  async save(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const { revision, ...content } = validate(editorUpdate, body);
    const resume = await this.load(id, candidate.id);
    if (isSavedVersion(resume)) throw new ConflictException("This version is immutable. Duplicate it to edit.");
    const updated = await this.db.resume.updateMany({
      where: { id: resume.id, userId: candidate.id, editorRevision: revision },
      data: { editorDraft: content, editorRevision: { increment: 1 }, ...(resume.builderDraft && { fileName: `${content.title}.pdf` }) },
    });
    if (!updated.count) throw stale();
    return this.result(content, revision + 1);
  }

  @Post(":id/versions")
  @UseGuards(OriginGuard)
  @privateResponse
  async createVersion(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const { revision } = validate(publishInput, body);
    return this.db.$transaction(async (db) => {
      const resume = await this.load(id, candidate.id, db);
      if (isSavedVersion(resume)) throw new ConflictException("This version is immutable. Duplicate or restore it.");
      if (resume.editorRevision !== revision) throw stale();
      return createResumeSnapshot(db, candidate.id, resume.sourceResumeId ?? resume.id, resumeEditorContent(resume));
    }, { isolationLevel: "RepeatableRead" });
  }

  @Post(":id/restore")
  @UseGuards(OriginGuard)
  @privateResponse
  async restore(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    return this.db.$transaction(async (db) => {
      const resume = await this.load(id, candidate.id, db);
      if (!isSavedVersion(resume)) throw new ConflictException("Choose a saved version to restore.");
      return createResumeSnapshot(db, candidate.id, resume.sourceResumeId ?? resume.id, resumeEditorContent(resume));
    }, { isolationLevel: "RepeatableRead" });
  }

  @Get(":id/pdf")
  @privateResponse
  async pdf(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    const content = resumeEditorContent(await this.load(id, candidate.id));
    return new StreamableFile(await renderResumePdf(content), {
      type: "application/pdf", disposition: 'attachment; filename="resumepilot-resume.pdf"',
    });
  }

  @Get(":id/docx")
  @privateResponse
  async docx(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    const content = resumeEditorContent(await this.load(id, candidate.id));
    return new StreamableFile(await renderResumeDocx(content), {
      type: wordMime, disposition: 'attachment; filename="resumepilot-resume.docx"',
    });
  }
}
