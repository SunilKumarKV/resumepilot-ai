import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode,
  Inject, NotFoundException, Param, Patch, Post, Req, UseFilters, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AnalysisRateFilter, RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { DatabaseService } from "../database/database.module.js";
import { Prisma, type MockInterview } from "../generated/prisma/client.js";
import { AnalysisService } from "./analysis.service.js";
import { practiceInput, practiceModes, type PracticeQuestion } from "./interview-practice.js";
import { assessmentInput, type MockAnswer } from "./mock-feedback.js";

const noStore = Header("Cache-Control", "private, no-store");
const missing = () => new NotFoundException("Mock interview not found.");
const startInput = practiceInput.extend({ mode: z.enum(practiceModes) }).strict();
const answerInput = z.strictObject({
  position: z.number().int().min(0).max(4),
  answer: z.string().trim().min(1).max(1500).refine((value) => !value.includes("\0")).nullable(),
});
const evaluateInput = z.strictObject({ provider: z.enum(["fake", "gemini"]), consent: z.literal(true) });

function owner(id: string, userId: string) {
  if (!z.uuid().safeParse(id).success) throw missing();
  return { id, userId };
}

function view(session: MockInterview) {
  const questions = session.questions as unknown as PracticeQuestion[];
  return {
    id: session.id, role: session.role, mode: session.mode, position: session.position, answers: session.answers,
    feedback: session.feedback, totalQuestions: questions.length, questions: questions.slice(0, Math.min(session.position + 1, questions.length))
      .map(({ points, ...question }, index) => index < session.position ? { ...question, points } : question),
  };
}

@Controller("mock-interviews")
@UseGuards(SessionGuard)
@UseFilters(AnalysisRateFilter)
export class MockInterviewsController {
  constructor(
    @Inject(AnalysisService) private readonly analysis: AnalysisService,
    @Inject(DatabaseService) private readonly db: DatabaseService,
  ) {}

  @Get()
  @noStore
  async list(@Req() { candidate }: SessionRequest) {
    const sessions = await this.db.mockInterview.findMany({
      where: { userId: candidate.id }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 50,
      select: { id: true, role: true, mode: true, position: true, updatedAt: true },
    });
    return { provider: this.analysis.jobAnalysisProvider(), sessions };
  }

  @Post()
  @noStore
  @UseGuards(OriginGuard)
  @RateLimit("ai")
  async start(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = startInput.safeParse(body);
    if (!input.success) throw new BadRequestException("Select a reviewed resume, a job and a mock interview mode.");
    const { mode, ...selection } = input.data;
    const { role, questions } = await this.analysis.practice(candidate.id, selection, mode);
    try {
      return view(await this.db.mockInterview.create({ data: {
        userId: candidate.id, resumeId: selection.resumeId, role: Array.from(role).slice(0, 120).join(""), mode, questions, answers: [],
      } }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") throw missing();
      throw error;
    }
  }

  @Get(":id")
  @noStore
  async get(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    const session = await this.db.mockInterview.findUnique({ where: owner(id, candidate.id) });
    if (!session) throw missing();
    return view(session);
  }

  @Patch(":id")
  @noStore
  @UseGuards(OriginGuard)
  async answer(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const where = owner(id, candidate.id);
    const session = await this.db.mockInterview.findUnique({ where });
    if (!session) throw missing();
    const input = answerInput.safeParse(body);
    if (!input.success) throw new BadRequestException("Write an answer of up to 1,500 characters or skip this question.");
    const { position, answer } = input.data;
    const answers = session.answers as MockAnswer[];
    if (position < session.position && answers[position]?.answer === answer) return view(session);
    if (position !== session.position) throw new ConflictException("Your interview advanced in another tab. Reopen it to continue.");
    const [updated] = await this.db.mockInterview.updateManyAndReturn({
      where: { ...where, position }, data: { answers: [...answers, { answer }], position: { increment: 1 } },
    });
    if (!updated) throw new ConflictException("Your interview changed. Reopen it to continue.");
    return view(updated);
  }

  @Post(":id/evaluate")
  @HttpCode(200)
  @noStore
  @UseGuards(OriginGuard)
  @RateLimit("ai")
  async evaluate(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const where = owner(id, candidate.id);
    const session = await this.db.mockInterview.findUnique({ where });
    if (!session) throw missing();
    if (session.feedback) return view(session);
    const input = evaluateInput.safeParse(body);
    if (!input.success) throw new BadRequestException("Confirm the evaluation provider before requesting feedback.");
    const questions = session.questions as unknown as PracticeQuestion[];
    const answers = session.answers as MockAnswer[];
    if (session.position !== questions.length) throw new ConflictException("Answer or skip all questions before evaluating the session.");

    const now = new Date();
    const lease = new Date(+now + 180_000);
    const claimed = await this.db.mockInterview.updateMany({
      where: { ...where, feedback: { equals: Prisma.DbNull }, OR: [
        { evaluationLease: null }, { evaluationLease: { lte: now } },
      ] },
      data: { evaluationLease: lease },
    });
    if (!claimed.count) {
      const current = await this.db.mockInterview.findUnique({ where });
      if (!current) throw missing();
      if (current.feedback) return view(current);
      throw new ConflictException("Evaluation is already running. Reopen your session to check for feedback.");
    }
    try {
      const feedback = await this.analysis.evaluateMock(candidate.id, input.data.provider,
        assessmentInput(session.role, questions, answers), questions.length, answers.filter(({ answer }) => answer === null).length);
      const [saved] = await this.db.mockInterview.updateManyAndReturn({
        where: { ...where, evaluationLease: lease }, data: { feedback, evaluationLease: null },
      });
      if (!saved) throw missing();
      return view(saved);
    } catch (error) {
      await this.db.mockInterview.updateMany({ where: { ...where, evaluationLease: lease }, data: { evaluationLease: null } });
      throw error;
    }
  }

  @Delete(":id")
  @HttpCode(204)
  @noStore
  @UseGuards(OriginGuard)
  async remove(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    const deleted = await this.db.mockInterview.deleteMany({ where: owner(id, candidate.id) });
    if (!deleted.count) throw missing();
  }
}
