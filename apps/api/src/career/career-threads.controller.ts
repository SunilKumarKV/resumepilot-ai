import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode,
  Inject, NotFoundException, Param, Post, Req, UseFilters, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AnalysisRateFilter, RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { AnalysisService } from "../analysis/analysis.service.js";
import { practiceText } from "../analysis/interview-practice.js";
import { DatabaseService } from "../database/database.module.js";
import { effectiveProfile, ownedResume } from "../matching/comparison.js";
import type { Evidence } from "./roadmap.js";

const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => !value.includes("\0"));
const createInput = z.strictObject({ title: text(120), role: text(120) });
const appendInput = z.strictObject({
  question: text(600), resumeId: z.uuid().optional(), consent: z.literal(true),
  provider: z.enum(["fake", "gemini"]), turns: z.number().int().min(0).max(10),
});
const privateResponse = Header("Cache-Control", "private, no-store");
const summary = { id: true, title: true, role: true, turns: true, createdAt: true } as const;
const missing = () => new NotFoundException("Career thread or selected resume not found.");

@Controller("career/threads")
@UseGuards(SessionGuard)
@UseFilters(AnalysisRateFilter)
export class CareerThreadsController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AnalysisService) private readonly analysis: AnalysisService,
  ) {}

  @Get()
  @privateResponse
  async list(@Req() { candidate }: SessionRequest) {
    return {
      provider: this.analysis.jobAnalysisProvider(),
      threads: await this.db.careerThread.findMany({
        where: { userId: candidate.id }, select: summary, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50,
      }),
    };
  }

  @Post()
  @privateResponse
  @UseGuards(OriginGuard)
  async create(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = validate(createInput, body);
    return this.db.careerThread.create({ data: { ...input, userId: candidate.id }, select: summary });
  }

  @Get(":id")
  @privateResponse
  async get(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    if (!z.uuid().safeParse(id).success) throw missing();
    const thread = await this.db.careerThread.findUnique({
      where: { id, userId: candidate.id },
      select: { ...summary, messages: {
        orderBy: { position: "asc" }, select: { position: true, speaker: true, content: true },
      } },
    });
    if (!thread) throw missing();
    return thread;
  }

  @Post(":id/messages")
  @privateResponse
  @UseGuards(OriginGuard)
  @RateLimit("ai")
  async append(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const userId = request.candidate.id;
    const thread = await this.get(request, id);
    const input = validate(appendInput, body);
    if (thread.turns >= 10) throw new ConflictException("Start a new thread to continue.");
    if (input.turns !== thread.turns) throw new ConflictException("Reopen this thread to see the latest messages.");
    const role = practiceText(thread.role).trim().slice(0, 120);
    const question = practiceText(input.question).trim().slice(0, 600);
    if (!question || question === "[redacted]" || !role || role === "[redacted]") {
      throw new BadRequestException("Enter a role and question without contact information.");
    }
    const evidence: Evidence[] = [{ kind: "role", topic: role, source: "Candidate's target role" }];
    if (input.resumeId) {
      const resume = await ownedResume(this.db, input.resumeId, userId);
      if (!resume) throw missing();
      for (const skill of effectiveProfile(resume.analysis).profile.skills.slice(0, 5)) {
        const topic = practiceText(skill.name).trim().slice(0, 140);
        if (topic && topic !== "[redacted]") evidence.push({ kind: "reviewed_skill", topic, source: "Reviewed resume skills" });
      }
    }

    const previous = thread.messages.find(({ position }) => position === thread.turns * 2 - 2);
    const prompt = previous ? `Earlier question: ${previous.content.slice(0, 160)}\nCurrent question: ${question}` : question;
    const suggestions = await this.analysis.careerRoadmap(userId, input.provider, {
      role, question: prompt, weeklyMinutes: 60, targetDate: null, evidence,
    });
    const answer = suggestions.map(({ title, task, evidence: source }) =>
      `${title}\n${task}\nSource: ${source.topic} (${source.source})`).join("\n\n");
    await this.db.$transaction(async (tx) => {
      const result = await tx.careerThread.updateMany({
        where: { id, userId, turns: input.turns }, data: { turns: { increment: 1 } },
      });
      if (!result.count) throw new ConflictException("The thread changed. Reopen it before sending another question.");
      await tx.careerThreadMessage.createMany({ data: [
        { threadId: id, position: thread.turns * 2, speaker: "candidate", content: question },
        { threadId: id, position: thread.turns * 2 + 1, speaker: "assistant", content: answer },
      ] });
    });
    return this.get(request, id);
  }

  @Delete(":id")
  @HttpCode(204)
  @privateResponse
  @UseGuards(OriginGuard)
  async remove(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    if (!z.uuid().safeParse(id).success) throw missing();
    const result = await this.db.careerThread.deleteMany({ where: { id, userId: candidate.id } });
    if (!result.count) throw missing();
  }
}
