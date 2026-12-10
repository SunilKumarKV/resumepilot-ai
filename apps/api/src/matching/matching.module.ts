import {
  BadRequestException, Body, Controller, Header, HttpCode, Inject, Module,
  NotFoundException, Post, Req, UnprocessableEntityException, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { review } from "../analysis/schema.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { explainGaps } from "./gaps.js";
import { rankCatalog } from "./recommendations.js";
import { scoreMatch } from "./score.js";

const requestSchema = z.strictObject({
  resumeId: z.uuid(),
  jobId: z.uuid(),
  jobSource: z.enum(["private", "sample"]),
});
const recommendationSchema = requestSchema.pick({ resumeId: true });
const jobFields = {
  title: true, requiredSkills: true, preferredSkills: true, minimumExperienceYears: true,
} as const;

@Controller()
@UseGuards(SessionGuard, OriginGuard)
class MatchingController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private ownedResume(id: string, userId: string) {
    return this.db.resume.findUnique({
      where: { id, userId },
      select: { fileName: true, analysis: { select: { extraction: true, edits: true } } },
    });
  }

  private profile(analysis: { extraction: unknown; edits: unknown } | null) {
    if (!analysis || (analysis.extraction === null && analysis.edits === null)) {
      throw new UnprocessableEntityException({
        code: "resume_profile_missing",
        message: "Open the resume preview and analyze it or add profile entries before continuing.",
      });
    }
    return review(analysis.extraction, analysis.edits).profile;
  }

  @Post("compare")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async compare(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select a saved resume and a job to compare.");

    const { resumeId, jobId, jobSource } = parsed.data;
    const userId = request.candidate.id;
    const [resume, job] = await Promise.all([
      this.ownedResume(resumeId, userId),
      jobSource === "sample"
        ? this.db.catalogJob.findUnique({ where: { id: jobId }, select: jobFields })
        : this.db.jobDescription.findUnique({ where: { id: jobId, userId }, select: jobFields }),
    ]);
    if (!resume || !job) throw new NotFoundException("The selected resume or job was not found.");
    const match = scoreMatch(this.profile(resume.analysis), job);
    return {
      resume: { id: resumeId, fileName: resume.fileName },
      job: { id: jobId, title: job.title, source: jobSource },
      ...match,
      gaps: explainGaps(match),
    };
  }

  @Post("recommendations")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async recommend(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = recommendationSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select a saved resume to recommend sample jobs.");

    const { resumeId } = parsed.data;
    const resume = await this.ownedResume(resumeId, request.candidate.id);
    if (!resume) throw new NotFoundException("The selected resume was not found.");
    const profile = this.profile(resume.analysis);
    const catalog = await this.db.catalogJob.findMany({ select: { id: true, company: true, ...jobFields } });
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
  controllers: [MatchingController],
})
export class MatchingModule {}
