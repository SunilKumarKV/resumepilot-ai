import { productionApplicationVisibility, productionReportVisibility } from "../jobs/production-visibility.js";
import { Controller, Get, Header, Inject, Module, Req, UseGuards } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import { ApplicationAnalyticsController } from "./application-analytics.controller.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";

@Controller("dashboard")
@UseGuards(SessionGuard)
class DashboardController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get("summary")
  @Header("Cache-Control", "private, no-store")
  async summary(@Req() request: SessionRequest) {
    const { id: userId } = request.candidate;
    const publishedResume = { userId, builderDraft: false };
    const activeResume = { ...publishedResume, archivedAt: null };
    const reviewed = { ...activeResume, analysis: { is: { OR: [
      { extraction: { not: Prisma.AnyNull } }, { edits: { not: Prisma.AnyNull } },
    ] } } };
    const reports = await productionReportVisibility(this.db);
    const [resumes, savedAnalyses, liveApplications, practiceApplications, latest, reviewedResume, latestReport, uploads, applications] =
      await this.db.$transaction([
        this.db.resume.count({ where: publishedResume }),
        this.db.savedAnalysis.count({ where: { userId, ...reports } }),
        this.db.application.count({ where: { userId, ...productionApplicationVisibility(), sample: false } }),
        this.db.application.count({ where: { userId, ...productionApplicationVisibility(), sample: true } }),
        this.db.resume.findFirst({ where: activeResume, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } }),
        this.db.resume.findFirst({ where: reviewed, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } }),
        this.db.savedAnalysis.findFirst({
          where: { userId, ...reports }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true },
        }),
        this.db.resume.findMany({
          where: publishedResume, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3,
          select: { id: true, fileName: true, createdAt: true },
        }),
        this.db.application.findMany({
          where: { userId, ...productionApplicationVisibility(), sample: false }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 3,
          select: { id: true, jobTitle: true, stage: true, updatedAt: true, campusName: true },
        }),
      ], { isolationLevel: "RepeatableRead" });

    return {
      counts: { resumes, savedAnalyses, liveApplications, practiceApplications },
      next: latestReport ? { kind: "report", id: latestReport.id }
        : reviewedResume ? { kind: "compare", id: reviewedResume.id }
        : latest ? { kind: "review", id: latest.id } : { kind: "upload" },
      activity: [
        ...uploads.map(({ id, fileName, createdAt }) => ({ kind: "resume", id, title: fileName, date: createdAt })),
        ...applications.map(({ id, jobTitle, stage, updatedAt, campusName }) => ({
          kind: "application", id, title: jobTitle, stage, campusName, date: updatedAt,
        })),
      ].sort((a, b) => b.date.getTime() - a.date.getTime() || a.id.localeCompare(b.id)).slice(0, 5),
    };
  }
}

@Module({ imports: [AccountsModule, DatabaseModule], controllers: [DashboardController, ApplicationAnalyticsController] })
export class DashboardModule {}
