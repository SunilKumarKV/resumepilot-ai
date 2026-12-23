import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, Inject,
  NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, SetMetadata, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { DatabaseService } from "../database/database.module.js";
import { assertAllowedJobUrl } from "../jobs/url-policy.js";
import { PlatformAdminGuard } from "./platform-admin.guard.js";

const permission = z.object({
  permissionBasis: z.enum(["company_permission", "partner_program", "terms_reviewed"]),
  permissionNote: z.string().trim().min(1).max(2000),
});

const companyInput = z.object({
  provider: z.enum(["greenhouse", "lever", "ashby", "smartrecruiters", "recruitee", "career_page"]),
  slug: z.string().trim().min(1).max(2048),
  displayName: z.string().trim().min(1).max(120),
  notes: z.string().trim().max(500).default(""),
}).strict();

@Controller("admin/job-source-companies")
@UseGuards(SessionGuard, PlatformAdminGuard)
@SetMetadata("platformAdminOnly", true)
export class JobSourceCompaniesController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  list() {
    return this.db.jobSourceCompany.findMany({ orderBy: [{ displayName: "asc" }, { id: "asc" }] });
  }

  @Post()
  @UseGuards(OriginGuard)
  async add(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = companyInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Enter a supported provider, board slug, and company name.");
    const { slug, ...fields } = parsed.data;
    const board = fields.provider === "career_page" ? await this.careerUrl(slug) : slug.toLowerCase();
    if (fields.provider !== "career_page" && !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(board)) {
      throw new BadRequestException("Enter a supported board slug.");
    }
    try {
      return await this.db.jobSourceCompany.create({ data: { ...fields, slug: board, createdBy: request.candidate.id } });
    } catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
        throw new ConflictException("That company board is already registered.");
      }
      throw error;
    }
  }

  @Patch(":id")
  @UseGuards(OriginGuard)
  toggle(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const parsed = permission.partial().extend({ enabled: z.boolean() }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException("Supply an enabled status.");
    const decision = permission.safeParse({ permissionBasis: parsed.data.permissionBasis, permissionNote: parsed.data.permissionNote });
    if (parsed.data.enabled && !decision.success) throw new BadRequestException("Record a permission basis and note before enabling.");
    return this.change(id, parsed.data.enabled, decision.data);
  }

  @Patch(":id/url")
  @UseGuards(OriginGuard)
  async updateUrl(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const parsed = z.object({ url: z.string().trim().min(1).max(2048) }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException("Enter a career-page URL.");
    const slug = await this.careerUrl(parsed.data.url);
    try {
      const updated = await this.db.jobSourceCompany.updateMany({
        where: { id, provider: "career_page", enabled: false },
        data: { slug, permissionBasis: null, permissionNote: "", lastSyncAt: null, lastSyncStatus: null },
      });
      if (!updated.count) throw new ConflictException("Disable the career page before changing its URL.");
      return { updated: true };
    } catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
        throw new ConflictException("That career page is already registered.");
      }
      throw error;
    }
  }

  private async careerUrl(input: string) {
    try {
      const { url } = await assertAllowedJobUrl(input);
      if (url.href.length > 2048) throw new Error("URL too long");
      return url.href;
    } catch { throw new BadRequestException("Enter an allowed public HTTPS career-page URL."); }
  }

  @Delete(":id")
  @UseGuards(OriginGuard)
  remove(@Param("id", ParseUUIDPipe) id: string) {
    return this.change(id, null);
  }

  private change(id: string, enabled: boolean | null, decision?: z.infer<typeof permission>) {
    return this.db.$transaction(async (tx) => {
      const [lock] = await tx.$queryRaw<{ id: string }[]>
        `SELECT id FROM job_source_companies WHERE id = ${id}::uuid FOR UPDATE`;
      if (!lock) throw new NotFoundException("Company board not found.");
      if (!enabled) {
        await tx.campusJob.updateMany({ where: { provider: `company:${id}`, cellId: null, status: "published" }, data: { status: "closed" } });
      }
      if (enabled === null) {
        await tx.jobSourceCompany.delete({ where: { id } });
        return { removed: true };
      }
      return tx.jobSourceCompany.update({ where: { id }, data: { enabled, ...decision } });
    });
  }
}
