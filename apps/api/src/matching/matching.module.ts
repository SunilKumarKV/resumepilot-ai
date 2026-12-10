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
import { scoreMatch } from "./score.js";

const requestSchema = z.strictObject({
  resumeId: z.uuid(),
  jobId: z.uuid(),
  jobSource: z.enum(["private", "sample"]),
});
const jobFields = {
  title: true, requiredSkills: true, preferredSkills: true, minimumExperienceYears: true,
} as const;

@Controller("compare")
@UseGuards(SessionGuard, OriginGuard)
class MatchingController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Post()
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async compare(@Req() request: SessionRequest, @Body() body: unknown) {
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select a saved resume and a job to compare.");

    const { resumeId, jobId, jobSource } = parsed.data;
    const userId = request.candidate.id;
    const [resume, job] = await Promise.all([
      this.db.resume.findUnique({
        where: { id: resumeId, userId },
        select: { fileName: true, analysis: { select: { extraction: true, edits: true } } },
      }),
      jobSource === "sample"
        ? this.db.catalogJob.findUnique({ where: { id: jobId }, select: jobFields })
        : this.db.jobDescription.findUnique({ where: { id: jobId, userId }, select: jobFields }),
    ]);
    if (!resume || !job) throw new NotFoundException("The selected resume or job was not found.");
    if (!resume.analysis || (resume.analysis.extraction === null && resume.analysis.edits === null)) {
      throw new UnprocessableEntityException("Open the resume preview and analyze it or add profile entries before comparing.");
    }

    const { profile } = review(resume.analysis.extraction, resume.analysis.edits);
    return {
      resume: { id: resumeId, fileName: resume.fileName },
      job: { id: jobId, title: job.title, source: jobSource },
      ...scoreMatch(profile, job),
    };
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [MatchingController],
})
export class MatchingModule {}
