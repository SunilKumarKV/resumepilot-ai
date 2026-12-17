import {
  BadRequestException, Body, Controller, Get, Header, HttpCode, Inject, Module, NotFoundException,
  Param, Post, Req, StreamableFile, UseGuards,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { editorContent, editorMetadata, isSavedVersion } from "../documents/document-input.js";
import { renderResumeDocx, renderResumePdf } from "../documents/resume-export.js";
import type { Prisma } from "../generated/prisma/client.js";
import { recordPrivacyEvent } from "./privacy-event.js";

const createInput = z.strictObject({
  hours: z.union([z.literal(1), z.literal(24), z.literal(168)]),
  download: z.boolean(),
  confirmed: z.literal(true),
});
const tokenInput = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/u) });
const downloadInput = tokenInput.extend({ format: z.enum(["pdf", "docx"]) });
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const missing = () => new NotFoundException("This resume link is unavailable.");
const noStore = Header("Cache-Control", "private, no-store");
const shareHeaders = { "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const active = () => ({ revokedAt: null, expiresAt: { gt: new Date() } });
const metadata = { id: true, createdAt: true, expiresAt: true, download: true } as const;

function publicContent(resume: { editorSnapshot: unknown; editorDraft: unknown; sourceResumeId: string | null; tailoring: unknown }) {
  const parsed = editorContent.safeParse(resume.editorSnapshot ?? resume.editorDraft);
  return isSavedVersion(resume) && parsed.success ? parsed.data : null;
}

@Controller("resume-editor/:id/shares")
@UseGuards(SessionGuard)
class OwnerShares {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async ownedVersion(db: Prisma.TransactionClient, id: string, userId: string) {
    if (!z.uuid().safeParse(id).success) throw missing();
    const resume = await db.resume.findUnique({ where: { id, userId }, select: editorMetadata });
    if (!resume) throw missing();
    if (!publicContent(resume)) throw new BadRequestException("Save an immutable version before sharing.");
  }

  @Get()
  @noStore
  async list(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    await this.ownedVersion(this.db, id, candidate.id);
    return this.db.resumeShare.findMany({ where: { resumeId: id, ...active() }, orderBy: { createdAt: "desc" }, select: metadata });
  }

  @Post()
  @RateLimit("account")
  @UseGuards(OriginGuard)
  @noStore
  async create(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const { hours, download } = validate(createInput, body);
    const token = randomBytes(32).toString("base64url");
    const share = await this.db.$transaction(async (tx) => {
      await this.ownedVersion(tx, id, candidate.id);
      const share = await tx.resumeShare.create({
        data: { resumeId: id, digest: digest(token), expiresAt: new Date(Date.now() + hours * 3_600_000), download },
        select: metadata,
      });
      await recordPrivacyEvent(tx, candidate.id, "share_created");
      return share;
    });
    return { ...share, token };
  }

  @Post(":shareId/revoke")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async revoke(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Param("shareId") shareId: string) {
    if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(shareId).success) throw missing();
    await this.db.$transaction(async (tx) => {
      const where = { id: shareId, resumeId: id, resume: { userId: candidate.id } };
      const changed = await tx.resumeShare.updateMany({ where: { ...where, revokedAt: null }, data: { revokedAt: new Date() } });
      if (changed.count) await recordPrivacyEvent(tx, candidate.id, "share_revoked");
      else if (!await tx.resumeShare.count({ where })) throw missing();
    });
  }
}

@Controller("shared-resume")
class SharedResume {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async read(token: string) {
    const row = await this.db.resumeShare.findUnique({
      where: { digest: digest(token), ...active() },
      select: { expiresAt: true, download: true, resume: { select: editorMetadata } },
    });
    const content = row && publicContent(row.resume);
    if (!row || !content) throw missing();
    return { content, expiresAt: row.expiresAt, download: row.download };
  }

  @Post("view")
  @HttpCode(200)
  @noStore
  @Header("X-Robots-Tag", shareHeaders["X-Robots-Tag"])
  @Header("Referrer-Policy", shareHeaders["Referrer-Policy"])
  view(@Body() body: unknown) {
    return this.read(validate(tokenInput, body).token);
  }

  @Post("download")
  @HttpCode(200)
  @noStore
  @Header("X-Robots-Tag", shareHeaders["X-Robots-Tag"])
  @Header("Referrer-Policy", shareHeaders["Referrer-Policy"])
  async download(@Body() body: unknown) {
    const { token, format } = validate(downloadInput, body);
    const { content, download } = await this.read(token);
    if (!download) throw missing();
    const buffer = await (format === "pdf" ? renderResumePdf(content) : renderResumeDocx(content));
    // Check again after rendering so revocation or expiry during rendering prevents delivery.
    if (!(await this.read(token)).download) throw missing();
    return new StreamableFile(buffer, {
      type: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      disposition: `attachment; filename="shared-resume.${format}"`,
    });
  }
}

@Module({ imports: [AccountsModule, DatabaseModule], controllers: [OwnerShares, SharedResume] })
export class SharesModule {}
