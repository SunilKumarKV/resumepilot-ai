import { productionApplicationVisibility } from "../jobs/production-visibility.js";
import { Controller, Get, Header, Inject, Req, UseGuards } from "@nestjs/common";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { DatabaseService } from "../database/database.module.js";
import { analyticsWindow, summarizeApplications } from "./application-analytics.js";

@Controller("dashboard/application-analytics")
@UseGuards(SessionGuard)
export class ApplicationAnalyticsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  async analytics(@Req() { candidate }: SessionRequest) {
    const now = new Date();
    const { start, months } = analyticsWindow(now);
    const history = await this.db.application.findMany({
      where: { ...productionApplicationVisibility(), userId: candidate.id, sample: false, createdAt: { gte: start, lte: now } },
      select: {
        createdAt: true, stage: true, outcome: true,
        events: { where: { kind: { in: ["stage", "outcome"] }, createdAt: { lte: now } }, select: { kind: true, details: true } },
      },
    });
    return summarizeApplications(history, months);
  }
}
