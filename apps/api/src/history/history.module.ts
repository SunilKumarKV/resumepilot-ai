import { productionReportVisibility } from "../jobs/production-visibility.js";
import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode, HttpException, Inject, InternalServerErrorException,
  Module, NotFoundException, Param, Post, Query, Req, StreamableFile, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { buildComparison, comparisonInput, comparisonJob } from "../matching/comparison.js";

import { renderReportPdf } from "./report-pdf.js";

const saveInput = comparisonInput.extend({
  requestId: z.uuid(),
  comparisonToken: z.string().regex(/^[a-f0-9]{64}$/),
});
const pageInput = z.strictObject({
  limit: z.string().regex(/^[1-9]\d?$/).transform(Number).pipe(z.number().max(50)).optional(),
  cursor: z.string().max(160).regex(/^[A-Za-z0-9_-]+$/).optional(),
});
const cursorInput = z.tuple([z.iso.datetime(), z.uuid()]);
const summary = { id: true, jobTitle: true, resumeName: true, score: true, createdAt: true, practice: true, jobSource: true } as const;
const savedIdentity = { id: true, resumeId: true, jobId: true, jobSource: true, comparisonToken: true } as const;

function cursor(value?: string) {
  if (!value) return undefined;
  try {
    const [date, id] = cursorInput.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
    return { createdAt: new Date(date), id };
  } catch {
    throw new BadRequestException("Invalid history cursor.");
  }
}

function reportId(value: string) {
  if (!z.uuid().safeParse(value).success) throw new NotFoundException("Saved report not found.");
  return value;
}

@Controller("saved-analyses")
@UseGuards(SessionGuard)
class HistoryController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Post()
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async save(@Req() request: SessionRequest, @Body() body: unknown) {
    const input = saveInput.safeParse(body);
    if (!input.success) throw new BadRequestException("Run a comparison before saving it.");
    const userId = request.candidate.id;
    const { requestId, comparisonToken, ...selection } = input.data;

    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.$transaction(async (transaction) => {
          const previous = await transaction.savedAnalysis.findUnique({
            where: { userId_requestId: { userId, requestId } }, select: savedIdentity,
          });
          if (previous) {
            if (!await transaction.savedAnalysis.findUnique({ where: { id: previous.id, ...await productionReportVisibility(transaction) }, select: { id: true } })) {
              throw new NotFoundException("Saved report not found.");
            }
            if (previous.resumeId !== selection.resumeId || previous.jobId !== selection.jobId ||
                previous.jobSource !== selection.jobSource || previous.comparisonToken !== comparisonToken) {
              throw new ConflictException("This save request belongs to another comparison.");
            }
            return { id: previous.id };
          }

          const { snapshot, comparison, practice } = await buildComparison(transaction, userId, selection);
          if (comparison.comparisonToken !== comparisonToken) {
            throw new ConflictException({
              code: "comparison_changed",
              message: "The comparison changed. Review the updated result before saving.",
              comparison,
            });
          }

          return transaction.savedAnalysis.create({
            data: {
              ...selection, userId, requestId, comparisonToken, snapshot, practice,
              resumeName: comparison.resume.fileName, jobTitle: comparison.job.title, score: comparison.score,
            },
            select: { id: true },
          });
        }, { isolationLevel: "RepeatableRead" });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === "P2003") throw new NotFoundException("The selected resume was not found.");
          if (attempt < 2 && (error.code === "P2002" || error.code === "P2034")) continue;
        }
        if (error instanceof HttpException) throw error;
        throw new InternalServerErrorException("The report could not be saved. Try again.");
      }
    }
  }

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list(@Req() request: SessionRequest, @Query() query: unknown) {
    const parsed = pageInput.safeParse(query);
    if (!parsed.success) throw new BadRequestException("Invalid history page.");
    const limit = parsed.data.limit ?? 10;
    const after = cursor(parsed.data.cursor);
    const rows = await this.db.savedAnalysis.findMany({
      where: {
        userId: request.candidate.id, ...await productionReportVisibility(this.db),
        ...(after && { OR: [
          { createdAt: { lt: after.createdAt } },
          { createdAt: after.createdAt, id: { lt: after.id } },
        ] }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: summary,
    });
    const reports = rows.slice(0, limit);
    const last = reports.at(-1);
    const nextCursor = rows.length > limit && last
      ? Buffer.from(JSON.stringify([last.createdAt.toISOString(), last.id])).toString("base64url")
      : null;
    return { reports, nextCursor };
  }

  private async ownedReport(id: string, userId: string) {
    const report = await this.db.savedAnalysis.findUnique({
      where: { id: reportId(id), userId, ...await productionReportVisibility(this.db) },
      select: { ...summary, resumeId: true, jobId: true, snapshot: true },
    });
    if (!report) throw new NotFoundException("Saved report not found.");
    return report;
  }

  @Get(":id/pdf")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async pdf(@Req() request: SessionRequest, @Param("id") id: string) {
    const report = await this.ownedReport(id, request.candidate.id);
    try {
      const pdf = await renderReportPdf(report);
      return new StreamableFile(pdf, {
        type: "application/pdf",
        disposition: `attachment; filename="resumepilot-analysis-${report.id}.pdf"`,
      });
    } catch {
      throw new InternalServerErrorException("The report PDF could not be generated. Retry Download PDF.");
    }
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  async detail(@Req() request: SessionRequest, @Param("id") id: string) {
    const userId = request.candidate.id;
    const report = await this.ownedReport(id, userId);
    const [job, resume] = await Promise.all([
      comparisonJob(this.db, userId, report),
      this.db.resume.findUnique({ where: { id: report.resumeId, userId }, select: { archivedAt: true } }),
    ]);
    const resumeArchived = Boolean(resume?.archivedAt);
    return { ...report, resumeArchived, canRunAgain: Boolean(job && resume && !resumeArchived) };
  }

  @Delete(":id")
  @HttpCode(204)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async remove(@Req() request: SessionRequest, @Param("id") id: string) {
    const { count } = await this.db.savedAnalysis.deleteMany({
      where: { id: reportId(id), userId: request.candidate.id, ...await productionReportVisibility(this.db) },
    });
    if (!count) throw new NotFoundException("Saved report not found.");
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [HistoryController],
})
export class HistoryModule {}
