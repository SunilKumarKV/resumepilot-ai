import { showPracticeJobs } from "../jobs/job-source-kind.js";
import {
  BadRequestException, Body, Controller, Header, HttpCode, Inject, Module,
  NotFoundException, Post, Req, UseGuards,
} from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { buildComparison, comparisonInput, effectiveProfile, jobFields, ownedResume } from "./comparison.js";
import { compareVersions, versionInput } from "./versions.js";
import { LiveRecommendationsController } from "./live-recommendations.controller.js";
import { KeywordInsertionController } from "./keyword-insertion.controller.js";
import { SkillsOptimizerController } from "./skills-optimizer.controller.js";
import { rankCatalog } from "./recommendations.js";

import { compareShortlist, rankResumes, resumeRankingInput, shortlistInput } from "./shortlist.js";

const recommendationSchema = comparisonInput.pick({ resumeId: true });

@Controller()
@UseGuards(SessionGuard, OriginGuard)
class MatchingController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Post("compare")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async compare(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = comparisonInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select a saved resume and a job to compare.");

    const { comparison } = await this.db.$transaction(
      (transaction) => buildComparison(transaction, request.candidate.id, parsed.data),
      { isolationLevel: "RepeatableRead" },
    );
    return comparison;
  }

  @Post("compare-versions")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async versions(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = versionInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select two different resumes and one job.");
    return this.db.$transaction(
      (transaction) => compareVersions(transaction, request.candidate.id, parsed.data),
      { isolationLevel: "RepeatableRead" },
    );
  }

  @Post("compare-jobs")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async shortlist(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = shortlistInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select two or three distinct live jobs and one resume.");
    return this.db.$transaction(
      (db) => compareShortlist(db, request.candidate.id, parsed.data),
      { isolationLevel: "RepeatableRead" },
    );
  }

  @Post("rank-resumes")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async rank(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = resumeRankingInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select a job and between two and twenty different resumes.");
    return this.db.$transaction(
      (db) => rankResumes(db, request.candidate.id, parsed.data),
      { isolationLevel: "RepeatableRead" },
    );
  }

  @Post("recommendations")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async recommend(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = recommendationSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select a saved resume to recommend sample jobs.");

    const { resumeId } = parsed.data;
    const resume = await ownedResume(this.db, resumeId, request.candidate.id);
    if (!resume) throw new NotFoundException("The selected resume was not found.");
    const profile = effectiveProfile(resume.analysis).profile;
    const catalog = !showPracticeJobs() ? [] : await this.db.catalogJob.findMany({ select: { id: true, company: true, ...jobFields } });
    const matches = rankCatalog(profile, catalog);
    return {
      resume: { id: resumeId, fileName: resume.fileName },
      status: matches.length ? "ranked" : "no_scorable_jobs",
      matches,
    };
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [MatchingController, LiveRecommendationsController, KeywordInsertionController, SkillsOptimizerController],
})
export class MatchingModule {}
