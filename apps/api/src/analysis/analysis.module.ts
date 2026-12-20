import {
  Body, Controller, Get, Header, HttpCode, Inject, Module,
  NotFoundException, Param, Patch, Post, Req, UseFilters, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AnalysisRateFilter, RateLimit } from "../accounts/attempt-limit.js";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { API_ENVIRONMENT } from "../config/environment.js";
import type { Environment } from "../config/environment.js";
import { DatabaseModule } from "../database/database.module.js";
import { AnalysisService } from "./analysis.service.js";
import { AI_PROVIDER, FakeResumeProvider, GeminiResumeProvider } from "./providers.js";
import type { ResumeAiProvider } from "./providers.js";

import { MockInterviewsController } from "./mock-interviews.controller.js";

import { CareerController } from "../career/career.controller.js";
import { CareerThreadsController } from "../career/career-threads.controller.js";
import { CareerProgressionController } from "../career/progression.controller.js";

import { AnalysisJobs, AnalysisJobsController } from "./analysis-jobs.js";

import { SemanticModule } from "../semantic/semantic.module.js";
import { TrackedExtraction } from "./tracked-extraction.js";

const resumeId = z.uuid();

function checkedId(value: string): string {
  if (!resumeId.safeParse(value).success) throw new NotFoundException("Resume not found.");
  return value;
}

@Controller("resumes/:id/analysis")
@UseGuards(SessionGuard)
@UseFilters(AnalysisRateFilter)
class AnalysisController {
  constructor(@Inject(AnalysisService) private readonly analysis: AnalysisService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  get(@Req() request: SessionRequest, @Param("id") id: string) {
    return this.analysis.get(checkedId(id), request.candidate.id);
  }

  @Post()
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  @RateLimit("ai")
  generate(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.analysis.generate(checkedId(id), request.candidate.id, body);
  }

  @Post("editorial")
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  @RateLimit("ai")
  editorial(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.analysis.editorial(checkedId(id), request.candidate.id, body);
  }

  @Post("project-coach")
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  @RateLimit("ai")
  coach(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.analysis.coach(checkedId(id), request.candidate.id, body);
  }

  @Post("tailoring")
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  @RateLimit("ai")
  tailor(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.analysis.tailor(checkedId(id), request.candidate.id, body);
  }

  @Post("tailoring/save")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  saveTailoring(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.analysis.saveTailoring(checkedId(id), request.candidate.id, body);
  }

  @Patch()
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  update(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.analysis.update(checkedId(id), request.candidate.id, body);
  }
}

@Controller("interview-practice")
@UseGuards(SessionGuard, OriginGuard)
@UseFilters(AnalysisRateFilter)
class InterviewPracticeController {
  constructor(@Inject(AnalysisService) private readonly analysis: AnalysisService) {}

  @Post()
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @RateLimit("ai")
  async generate(@Req() request: SessionRequest, @Body() body: unknown) {
    const { questions } = await this.analysis.practice(request.candidate.id, body);
    return { questions: questions.map(({ question, points, source }) => ({ question, points, source })) };
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule, SemanticModule],
  exports: [AnalysisService, AnalysisJobs],
  controllers: [AnalysisController, InterviewPracticeController, MockInterviewsController, CareerController, CareerThreadsController, CareerProgressionController, AnalysisJobsController],
  providers: [
    AnalysisService, AnalysisJobs, TrackedExtraction,
    {
      provide: AI_PROVIDER,
      inject: [API_ENVIRONMENT],
      useFactory: (env: Environment): ResumeAiProvider | null => {
        if (env.AI_PROVIDER === "fake") return new FakeResumeProvider();
        if (env.AI_PROVIDER === "gemini" && env.GEMINI_API_KEY) {
          return new GeminiResumeProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL, env.GEMINI_TASK_MODELS);
        }
        return null;
      },
    },
  ],
})
export class AnalysisModule {}
