import { productionReportVisibility } from "../jobs/production-visibility.js";
import {
  Controller, Delete, Get, Header, HttpCode, Inject, NotFoundException, Param, Put, Req, UseGuards,
} from "@nestjs/common";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { asCoordinator, noCell, placementId } from "./access.js";
import { sharedReport, sharedReportFields } from "./shared-report.js";

const missingReport = () => new NotFoundException("Report not found or sharing is unavailable.");

@Controller("placement")
@UseGuards(SessionGuard)
export class SharingController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get("reports/:id/sharing")
  @Header("Cache-Control", "private, no-store")
  async preview(@Req() request: SessionRequest, @Param("id") id: string) {
    const userId = request.candidate.id;
    const report = await this.db.savedAnalysis.findUnique({
      where: { id: placementId(id), userId, ...await productionReportVisibility(this.db) }, select: { ...sharedReportFields, placementGrants: { select: { cellId: true } } },
    });
    if (!report) throw missingReport();
    const membership = await this.db.placementMembership.findMany({
      where: { userId, role: "student" }, orderBy: [{ cell: { name: "asc" } }, { cellId: "asc" }],
      select: { cell: { select: { id: true, name: true } } },
    });
    return {
      preview: sharedReport(report),
      cells: membership.map(({ cell }) => ({ ...cell, shared: report.placementGrants.some(({ cellId }) => cellId === cell.id) })),
    };
  }

  @Put("reports/:id/sharing/:cellId")
  @HttpCode(204)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async grant(@Req() request: SessionRequest, @Param("id") id: string, @Param("cellId") cell: string) {
    const studentId = request.candidate.id;
    const reportId = placementId(id);
    const cellId = placementId(cell);
    try {
      await this.db.$transaction(async (tx) => {
        const report = await tx.savedAnalysis.findUnique({ where: { id: reportId, userId: studentId, ...await productionReportVisibility(tx) }, select: { id: true } });
        if (!report) throw missingReport();
        const member = await tx.placementMembership.findUnique({
          where: { cellId_userId: { cellId, userId: studentId }, role: "student" }, select: { cellId: true },
        });
        if (!member) throw noCell();
        await tx.reportSharingGrant.createMany({ data: { reportId, cellId, studentId }, skipDuplicates: true });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") throw missingReport();
      throw error;
    }
  }

  @Delete("reports/:id/sharing/:cellId")
  @HttpCode(204)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  async revoke(@Req() request: SessionRequest, @Param("id") id: string, @Param("cellId") cell: string) {
    const studentId = request.candidate.id;
    await this.db.reportSharingGrant.deleteMany({
      where: { reportId: placementId(id), cellId: placementId(cell), studentId, report: { userId: studentId, ...await productionReportVisibility(this.db) } },
    });
  }

  @Get("cells/:cellId/reports")
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: SessionRequest, @Param("cellId") cellId: string) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const grants = await tx.reportSharingGrant.findMany({
        where: { cellId, student: { role: "student" }, report: await productionReportVisibility(this.db) },
        orderBy: [{ createdAt: "desc" }, { reportId: "asc" }],
        select: { reportId: true, report: { select: sharedReportFields } },
      });
      return grants.map(({ reportId, report }) => {
        const { jobTitle, reportDate, score } = sharedReport(report);
        return { id: reportId, jobTitle, reportDate, score };
      });
    });
  }

  @Get("cells/:cellId/reports/:id")
  @Header("Cache-Control", "private, no-store")
  detail(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Param("id") id: string) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const grant = await tx.reportSharingGrant.findUnique({
        where: { reportId_cellId: { reportId: placementId(id), cellId }, student: { role: "student" }, report: await productionReportVisibility(this.db) },
        select: { report: { select: sharedReportFields } },
      });
      if (!grant) throw missingReport();
      return sharedReport(grant.report);
    });
  }
}
