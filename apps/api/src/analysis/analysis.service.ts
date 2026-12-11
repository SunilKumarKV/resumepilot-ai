import {
  BadRequestException, ConflictException, GatewayTimeoutException, HttpException, HttpStatus, Inject,
  Injectable, InternalServerErrorException, NotFoundException, ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { API_ENVIRONMENT } from "../config/environment.js";
import type { Environment } from "../config/environment.js";
import { DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { AI_PROVIDER } from "./providers.js";
import type { ResumeAiProvider } from "./providers.js";
import { needsContributionDetail, projectInput, reviewBullets } from "./project-coach.js";
import { generationSchema, prepareResume, review, updateSchema, verifyExtraction } from "./schema.js";

const savedFields = { extraction: true, edits: true, extractedAt: true, editedAt: true, editVersion: true } as const;
const missingResume = () => new NotFoundException("Resume not found.");

@Injectable()
export class AnalysisService {
  private windowEnds = 0;
  private attempts = new Map<string, number>();
  private totalAttempts = 0;

  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly config: Environment,
    @Inject(AI_PROVIDER) private readonly provider: ResumeAiProvider | null,
  ) {}

  private limit(candidate: string) {
    const now = Date.now();
    if (now >= this.windowEnds) {
      this.windowEnds = now + 60_000;
      this.attempts.clear();
      this.totalAttempts = 0;
    }
    const attempts = this.attempts.get(candidate) ?? 0;
    if (attempts >= 3 || this.totalAttempts >= 30) {
      throw new HttpException("Analysis limit reached. Try again in a minute.", HttpStatus.TOO_MANY_REQUESTS);
    }
    this.attempts.set(candidate, attempts + 1);
    this.totalAttempts++;
  }

  private async requireResume(id: string, userId: string) {
    if (!await this.db.resume.findUnique({ where: { id, userId }, select: { id: true } })) {
      throw missingResume();
    }
  }

  private async ensureAnalysis(resumeId: string) {
    try {
      await this.db.resumeAnalysis.createMany({ data: { resumeId }, skipDuplicates: true });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw missingResume();
      }
      throw new InternalServerErrorException("The analysis could not be saved. Try again.");
    }
  }

  async get(id: string, userId: string) {
    const resume = await this.db.resume.findUnique({
      where: { id, userId },
      select: { analysis: { select: savedFields } },
    });
    if (!resume) throw missingResume();
    const analysis = resume.analysis;
    return {
      provider: this.provider?.name ?? "disabled",
      extractedAt: analysis?.extractedAt ?? null,
      editedAt: analysis?.editedAt ?? null,
      editVersion: analysis?.editVersion ?? 0,
      ...review(analysis?.extraction, analysis?.edits),
    };
  }

  async update(id: string, userId: string, body: unknown) {
    await this.requireResume(id, userId);
    const input = updateSchema.safeParse(body);
    if (!input.success) {
      throw new BadRequestException("Check your entries. Use up to 24 per section, 120 characters per name, and 180 per detail.");
    }
    const update = input.data;
    await this.ensureAnalysis(id);
    let count: number;
    try {
      ({ count } = await this.db.resumeAnalysis.updateMany({
        where: { resumeId: id, editVersion: update.editVersion, resume: { userId } },
        data: { edits: update.edits, editVersion: { increment: 1 }, editedAt: new Date() },
      }));
    } catch {
      throw new InternalServerErrorException("Corrections could not be saved. Try again.");
    }
    if (!count) {
      await this.requireResume(id, userId);
      throw new ConflictException("These corrections are out of date. Reload to see the latest saved profile.");
    }
    return this.get(id, userId);
  }

  async generate(id: string, userId: string, body: unknown) {
    await this.requireResume(id, userId);
    const input = generationSchema.safeParse(body);
    if (!input.success) throw new BadRequestException("Confirm the analysis provider before analyzing.");
    if (!this.provider) throw new ServiceUnavailableException("Analysis is unavailable. Your saved profile is still available.");
    if (this.provider.name !== input.data.provider) {
      throw new ConflictException("The analysis provider changed. Reopen this resume and review the transfer before retrying.");
    }
    await this.ensureAnalysis(id);

    const now = new Date();
    const generationToken = randomUUID();
    const claim = await this.db.resumeAnalysis.updateMany({
      where: {
        resumeId: id,
        resume: { userId },
        OR: [{ generationUntil: null }, { generationUntil: { lte: now } }],
      },
      data: { generationToken, generationUntil: new Date(now.getTime() + this.config.AI_TIMEOUT_MS + 15_000) },
    });
    if (!claim.count) {
      await this.requireResume(id, userId);
      throw new ConflictException("Analysis is already running for this resume. Try again shortly.");
    }

    try {
      this.limit(userId);
      const resume = await this.db.resume.findUnique({
        where: { id, userId },
        select: { extractedText: true },
      });
      if (!resume) throw missingResume();
      const text = prepareResume(resume.extractedText);
      if (!text) throw new UnprocessableEntityException("This resume has no usable text after contact and instruction filtering.");
      const extraction = await this.extract(this.provider, text, resume.extractedText);

      let count: number;
      try {
        ({ count } = await this.db.resumeAnalysis.updateMany({
          where: { resumeId: id, generationToken, resume: { userId } },
          data: { extraction, extractedAt: new Date() },
        }));
      } catch {
        throw new InternalServerErrorException("The analysis could not be saved. Try again.");
      }
      if (!count) {
        await this.requireResume(id, userId);
        throw new ConflictException("This analysis attempt expired. Try again.");
      }
    } finally {
      await this.db.resumeAnalysis.updateMany({
        where: { resumeId: id, generationToken },
        data: { generationToken: null, generationUntil: null },
      }).catch(() => undefined); // The lease expires even if cleanup cannot reach PostgreSQL.
    }

    return this.get(id, userId);
  }

  async coach(id: string, userId: string, body: unknown) {
    const resume = await this.db.resume.findUnique({
      where: { id, userId },
      select: { analysis: { select: { extraction: true, edits: true } } },
    });
    if (!resume) throw missingResume();
    const parsed = projectInput.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException("Confirm the project details and complete the required fields. Include a number in any measured result.");
    }
    const { projectId, provider, title, problem, tools, contribution, result, measurement } = parsed.data;
    if (projectId) {
      const projects = review(resume.analysis?.extraction, resume.analysis?.edits).profile.projects;
      if (!projects.some((project) => project.id === projectId)) throw new NotFoundException("Project not found.");
    }
    if (needsContributionDetail(contribution)) {
      throw new UnprocessableEntityException("Which feature did you build or test? Name it and describe what you personally did.");
    }
    if (!this.provider) throw new ServiceUnavailableException("Project drafting is unavailable. Your project details are still in the form.");
    if (provider !== this.provider.name) {
      throw new ConflictException("The provider changed. Reload your profile and review the transfer before trying again.");
    }
    this.limit(userId);
    const ai = this.provider;
    const facts = { title, problem, tools, contribution, result, measurement };
    const bullets = await this.withProvider(
      async (signal) => reviewBullets(await ai.draftProject(facts, signal), facts),
      "Project drafting took too long. Retry Generate Bullets. Your details are still in the form.",
      "Project drafts could not be verified. Check your facts and retry Generate Bullets.",
    );
    return { bullets };
  }

  private extract(provider: ResumeAiProvider, text: string, originalText: string) {
    return this.withProvider(
      async (signal) => verifyExtraction(await provider.extract(text, signal), text, originalText),
      "Analysis took too long. Try again. Your saved profile is still available.",
      "Analysis could not be generated. Try again. Your saved profile is still available.",
    );
  }

  private async withProvider<T>(run: (signal: AbortSignal) => Promise<T>, timeoutMessage: string, failureMessage: string) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("Provider deadline exceeded"));
        }, this.config.AI_TIMEOUT_MS);
      });
      return await Promise.race([run(controller.signal), deadline]);
    } catch {
      if (controller.signal.aborted) {
        throw new GatewayTimeoutException(timeoutMessage);
      }
      throw new ServiceUnavailableException(failureMessage);
    } finally {
      clearTimeout(timer);
    }
  }
}
