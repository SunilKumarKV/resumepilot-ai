import {
  BadRequestException, Body, ConflictException, Controller, Get, Header, Inject, Param, ParseUUIDPipe,
  Patch, Post, Req, SetMetadata, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { PlatformAdminGuard } from "../admin/platform-admin.guard.js";
import { DatabaseService } from "../database/database.module.js";
import { assertAllowedJobUrl, validateJobUrl } from "./url-policy.js";

const suggestionInput = z.object({
  url: z.string().trim().max(2048),
  displayName: z.string().trim().min(1).max(120),
}).strict();

@Controller("company-suggestions")
@UseGuards(SessionGuard)
export class CompanySuggestionsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Post()
  @UseGuards(OriginGuard)
  @RateLimit("companySuggestion")
  async suggest(@Req() request: SessionRequest, @Body() body: unknown) {
    const fields = validate(suggestionInput, body);
    let url: URL;
    try {
      url = validateJobUrl(fields.url);
      if (url.href.length > 2048) throw new Error("URL too long");
    } catch { throw new BadRequestException("Enter an allowed HTTPS company career-page URL."); }
    const host = url.hostname.replace(/^www\./, "");
    await this.db.companySuggestion.createMany({
      data: [{ url: url.href, displayName: fields.displayName, host, submittedBy: request.candidate.id }],
      skipDuplicates: true,
    });
    return { received: true };
  }
}

@Controller("admin/company-suggestions")
@UseGuards(SessionGuard, PlatformAdminGuard)
@SetMetadata("platformAdminOnly", true)
export class AdminCompanySuggestionsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  list() {
    return this.db.companySuggestion.findMany({
      where: { status: "pending" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 100,
      select: { id: true, url: true, host: true, displayName: true },
    });
  }

  @Patch(":id")
  @UseGuards(OriginGuard)
  async review(@Req() request: SessionRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { status } = validate(z.object({ status: z.enum(["approved", "rejected"]) }).strict(), body);
    const suggestion = await this.db.companySuggestion.findUnique({ where: { id } });
    if (suggestion?.status !== "pending") throw new ConflictException("This suggestion is no longer pending.");
    if (status === "approved") {
      try { await assertAllowedJobUrl(suggestion.url); }
      catch { throw new BadRequestException("This career page does not resolve to an allowed public address."); }
    }
    return this.db.$transaction(async (tx) => {
      const changed = await tx.companySuggestion.updateMany({ where: { id, status: "pending" }, data: { status } });
      if (!changed.count) throw new ConflictException("This suggestion is no longer pending.");
      if (status === "approved") {
        await tx.jobSourceCompany.upsert({
          where: { provider_slug: { provider: "career_page", slug: suggestion.url } },
          create: { provider: "career_page", slug: suggestion.url, displayName: suggestion.displayName,
            enabled: false, createdBy: request.candidate.id },
          update: {},
        });
      }
      return { status };
    });
  }
}
