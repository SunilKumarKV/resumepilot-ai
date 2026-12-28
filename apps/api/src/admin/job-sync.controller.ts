import { sendMonitoring } from "../error-monitor.js";
import { completeJobSync, type SyncChanges } from "../jobs/after-sync.js";
import { embeddingsWaiting } from "../semantic/job-index.js";
import { embeddingVersion } from "../semantic/embeddings.js";
import {
  Body, ConflictException, Controller, Get, Header, HttpCode, Inject, Param, Post, SetMetadata, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import { utcDay } from "../placement/access.js";
import { RateLimit } from "../accounts/attempt-limit.js";
import { validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";
import { adzunaAdapter } from "../jobs/providers/adzuna.js";
import { careerPageAdapter } from "../jobs/providers/career-page.js";
import { companyBoardAdapter } from "../jobs/providers/public-boards.js";
import { reconcileProviderDuplicates } from "../jobs/provider-deduplication.js";
import { minimumSyncIntervalMs, runConfiguredJobSource } from "../jobs/run-all-syncs.js";
import { PlatformAdminGuard } from "./platform-admin.guard.js";

@Controller("admin/job-sync")
@UseGuards(SessionGuard, PlatformAdminGuard)
@SetMetadata("platformAdminOnly", true)
export class JobSyncController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async sources() {
    const adzuna = adzunaAdapter();
    const country = process.env.ADZUNA_COUNTRY;
    const adzunaSource = country && /^[a-z]{2}$/.test(country) ? `Adzuna:${country}` : "Adzuna";
    const companies = await this.db.jobSourceCompany.findMany({ orderBy: [{ displayName: "asc" }, { id: "asc" }] });
    return [
      { source: adzuna?.source ?? adzunaSource, label: "Adzuna", enabled: !!adzuna, adapter: () => adzuna },
      ...companies.map((company) => ({
        source: `company:${company.id}`, label: company.displayName,
        enabled: company.enabled && !!company.permissionBasis && !!company.permissionNote.trim() &&
          (company.provider !== "career_page" || Boolean(process.env.PUBLIC_SITE_URL)) &&
          process.env[company.provider === "career_page" ? "ENABLE_CAREER_PAGE_SYNC" : "ENABLE_COMPANY_BOARD_SYNC"] === "true",
        adapter: () => company.provider === "career_page" ? careerPageAdapter(company) : companyBoardAdapter(company),
      })),
    ];
  }

  @Get()
  @Header("Cache-Control", "private, no-store")
  async status() {
    const sources = await this.sources();
    return Promise.all(sources.map(async ({ source, label, enabled }) => {
      const [latest, attempted, lastError] = await Promise.all([
        this.db.jobSyncRun.findFirst({ where: { provider: source }, orderBy: [{ completedAt: "desc" }, { id: "desc" }] }),
        this.db.jobSyncRun.findFirst({ where: { provider: source, outcome: { not: "skipped" } }, orderBy: [{ completedAt: "desc" }, { id: "desc" }] }),
        this.db.jobSyncRun.findFirst({
          where: { provider: source, errors: { isEmpty: false } }, orderBy: [{ completedAt: "desc" }, { id: "desc" }],
          select: { errors: true },
        }),
      ]);
      return {
        source, label, enabled, lastSyncAt: attempted?.completedAt ?? null, outcome: latest?.outcome ?? null,
        opened: latest?.opened ?? 0, updated: latest?.updated ?? 0, closed: latest?.closed ?? 0,
        error: lastError?.errors.at(-1) ?? null,
      };
    }));
  }

  @Get("readiness")
  @Header("Cache-Control", "private, no-store")
  async readiness() {
    const env = process.env;
    const sources = await this.sources();
    const enabled = sources.filter((source) => source.enabled).map(({ source }) => source);
    const lastSuccess = await this.db.jobSyncRun.findFirst({
      where: { provider: { in: enabled }, outcome: "complete" },
      orderBy: { completedAt: "desc" }, select: { completedAt: true },
    });
    return {
      "AI provider": env.AI_PROVIDER === "gemini" && Boolean(env.GEMINI_API_KEY?.trim()),
      Embeddings: env.JOB_EMBEDDINGS === "gemini" && Boolean(env.GEMINI_API_KEY?.trim()),
      Mail: env.MAIL_DRIVER === "smtp" && Boolean(env.SMTP_HOST && env.SMTP_FROM),
      "Billing mode": false,
      "Job sync enabled": enabled.length > 0,
      "Last successful job sync": Boolean(lastSuccess && Date.now() - lastSuccess.completedAt.getTime() <= 48 * 3_600_000),
      "Public site URL": /^https:\/\//.test(env.PUBLIC_SITE_URL ?? ""),
      "Error monitoring configured": URL.canParse(env.ERROR_MONITOR_URL ?? "") && new URL(env.ERROR_MONITOR_URL!).protocol === "https:",
      "Indexing enabled": env.WEB_INDEXABLE === "true",
    };
  }

  @Get("attribution")
  @Header("Cache-Control", "private, no-store")
  async attribution() {
    return (await this.sources()).filter(({ enabled }) => enabled).map(({ source, label }) => ({
      source, label, requirements: source.startsWith("Adzuna:")
        ? "Display the Adzuna attribution link with imported listings and follow the licence terms."
        : "Show the company source and original posting link. Follow the company permission conditions.",
    }));
  }

  @Get("embedding-lag")
  @Header("Cache-Control", "private, no-store")
  async embeddingLag() {
    return { waiting: await embeddingsWaiting(this.db, embeddingVersion(process.env)) };
  }

  @Get("health")
  @Header("Cache-Control", "private, no-store")
  async health() {
    const [success, openListings] = await Promise.all([
      this.db.jobSyncRun.findFirst({
        where: { outcome: "complete", OR: [{ provider: { startsWith: "company:" } }, { provider: { startsWith: "Adzuna:" } }] },
        orderBy: { completedAt: "desc" }, select: { completedAt: true },
      }),
      this.db.campusJob.count({
        where: {
          cellId: null, status: "published", duplicateOfId: null,
          AND: [
            { OR: [{ provider: { startsWith: "company:" } }, { provider: { startsWith: "Adzuna:" } }] },
            { OR: [{ closingDate: null }, { closingDate: { gte: utcDay() } }] },
          ],
        },
      }),
    ]);
    return { jobs: { lastSuccessfulSyncAt: success?.completedAt ?? null, openListings } };
  }

  @Post(":source")
  @UseGuards(OriginGuard)
  @RateLimit("account")
  @HttpCode(202)
  async run(@Param("source") source: string, @Body() body: unknown) {
    const input = validate(z.object({ force: z.boolean().default(false) }).strict(), body);
    const selected = (await this.sources()).find((entry) => entry.source === source && entry.enabled);
    if (!selected) throw new ConflictException("This job source is disabled or unavailable.");
    const changes: SyncChanges = { publishedIds: [], openedIds: [] };
    void runConfiguredJobSource(this.db, source, selected.adapter, input.force ? 0 : minimumSyncIntervalMs(), undefined, input.force, changes)
      .then(async () => {
        await reconcileProviderDuplicates(this.db);
        await completeJobSync(this.db, changes);
      }).catch(async () => {
        console.error(JSON.stringify({ event: "job_sync", source, outcome: "follow_up_failed", errors: 1 }));
        await sendMonitoring({ service: "resumepilot-api", event: "job_sync_failure", outcome: "failed", stage: "follow_up" });
      });
    return { accepted: true };
  }
}
