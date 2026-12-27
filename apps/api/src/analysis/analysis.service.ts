import { requireWorkflowRevision } from "../workflows/source.js";
import { recordPrivacyEvent } from "../privacy/privacy-event.js";
import { editorialOptions, resumeQuality, selectEditorial } from "./resume-quality.js";
import { jobAnalysisRequest, verifyJobDraft } from "../jobs/job-analysis.js";
import {
  BadRequestException, ConflictException, GatewayTimeoutException, Inject,
  Injectable, InternalServerErrorException, Logger, NotFoundException, ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { editorMetadata, isSavedVersion, letterInput } from "../documents/document-input.js";
import { sections } from "./schema.js";
import { API_ENVIRONMENT } from "../config/environment.js";
import type { Environment } from "../config/environment.js";
import { DatabaseService } from "../database/database.module.js";
import { AttemptLimit } from "../accounts/attempt-limit.js";
import { Prisma } from "../generated/prisma/client.js";
import { comparisonJob, effectiveProfile, evaluateComparison, ownedResume } from "../matching/comparison.js";
import { practiceInput, practiceText, reviewPractice } from "./interview-practice.js";
import type { PracticeFact, PracticeMode } from "./interview-practice.js";
import { AI_PROVIDER } from "./providers.js";
import type { ResumeAiProvider } from "./providers.js";
import { needsContributionDetail, projectInput, reviewBullets } from "./project-coach.js";
import { ExtractionSchemaError, generationSchema, prepareResume, review, updateSchema, verifyExtractionEvidence } from "./schema.js";

import { draftInput, reviewTailoring, saveTailoringInput, tailoringFacts, tailoringRevision } from "./tailoring.js";
import type { TailoringRequest } from "./tailoring.js";

import { reviewAssessment, type AssessmentInput } from "./mock-feedback.js";

import { reviewRoadmap, type CareerContext } from "../career/roadmap.js";

import { accountProvider, captureProviderFailure, countUnsupported } from "./accounted-provider.js";
import type { AiTask } from "./prompt-registry.js";
import { resumeProvenance } from "./tracked-extraction.js";

const savedFields = { provenance: true, extraction: true, edits: true, extractedAt: true, editedAt: true, editVersion: true } as const;
const missingResume = () => new NotFoundException("Resume not found.");

@Injectable()
export class AnalysisService {
  private readonly logger = new Logger(AnalysisService.name);
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly config: Environment,
    @Inject(AI_PROVIDER) private readonly provider: ResumeAiProvider | null,
    @Inject(AttemptLimit) private readonly attempts: AttemptLimit,
  ) {}

  private async requireResume(id: string, userId: string) {
    const resume = await this.db.resume.findUnique({ where: { id, userId }, select: editorMetadata });
    if (!resume) throw missingResume();
    if (resume.builderDraft || isSavedVersion(resume)) {
      throw new ConflictException("Open the resume editor to edit a draft or duplicate an immutable version.");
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
      select: { ...editorMetadata, extractedText: true, analysis: { select: savedFields } },
    });
    if (!resume) throw missingResume();
    const analysis = resume.analysis;
    const reviewed = review(analysis?.extraction, analysis?.edits);
    return {
      provider: this.provider?.name ?? "disabled",
      fallbackAvailable: this.provider?.name === "gemini" && Boolean(this.config.GEMINI_RESUME_FALLBACK_MODEL),
      provenance: analysis?.provenance ?? null,
      readOnly: resume.builderDraft || isSavedVersion(resume),
      extractedAt: analysis?.extractedAt ?? null,
      editedAt: analysis?.editedAt ?? null,
      editVersion: analysis?.editVersion ?? 0,
      ...reviewed,
      quality: resumeQuality(resume.extractedText, reviewed.profile),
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
    const [claim] = await this.db.resumeAnalysis.updateManyAndReturn({
      where: {
        resumeId: id,
        resume: { userId },
        OR: [{ generationUntil: null }, { generationUntil: { lte: now } }],
      },
      data: { generationToken, generationUntil: new Date(now.getTime() + this.config.AI_TIMEOUT_MS + 15_000) },
    });
    if (!claim) {
      await this.requireResume(id, userId);
      throw new ConflictException("Analysis is already running for this resume. Try again shortly.");
    }

    try {
      await this.attempts.generation(userId);
      const resume = await this.db.resume.findUnique({
        where: { id, userId },
        select: { extractedText: true },
      });
      if (!resume) throw missingResume();
      const text = prepareResume(resume.extractedText);
      if (!text) throw new UnprocessableEntityException("This resume has no usable text after contact and instruction filtering.");
      await recordPrivacyEvent(this.db, userId, `consent_${this.provider.name}_resume`);
      const extraction = await this.extract(userId, this.provider, text, resume.extractedText);

      let count: number;
      try {
        ({ count } = await this.db.resumeAnalysis.updateMany({
          where: { resumeId: id, generationToken, generationVersion: claim.generationVersion, resume: { userId } },
          data: { extraction, extractedAt: new Date(), generationVersion: { increment: 1 }, cacheKey: null,
            provenance: resumeProvenance(this.config, this.provider.name) },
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
    await this.attempts.generation(userId);
    const ai = this.provider;
    const facts = { title, problem, tools, contribution, result, measurement };
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_coach`);
    const bullets = await this.withAccounting(userId, ai, "project coach",
      async (signal) => reviewBullets(await ai.draftProject(facts, signal), facts),
      "Project drafting took too long. Retry Generate Bullets. Your details are still in the form.",
      "Project drafts could not be verified. Check your facts and retry Generate Bullets.",
    );
    return { bullets };
  }

  private async tailoringContext(db: Prisma.TransactionClient, id: string, userId: string,
    selection: { jobId: string; jobSource: "campus" | "sample" | "private" }, workflowRevision?: string) {
    const [resume, job] = await Promise.all([ownedResume(db, id, userId), comparisonJob(db, userId, selection)]);
    if (!resume || !job) throw new NotFoundException("The selected resume or job is unavailable.");
    if (workflowRevision) requireWorkflowRevision(workflowRevision, id, selection.jobId, resume, job);
    const { profile, revision } = effectiveProfile(resume.analysis);
    const { title, requiredSkills, preferredSkills, minimumExperienceYears, updatedAt } = job;
    const requirements = { title, requiredSkills, preferredSkills, minimumExperienceYears };
    const input: TailoringRequest = {
      requirements,
      facts: tailoringFacts(profile, requiredSkills, preferredSkills),
    };
    if (!input.facts.length) throw new UnprocessableEntityException("Add job-relevant skills you can evidence, or review your project or work details before tailoring.");
    return {
      input, job, revision,
      token: tailoringRevision(input, id, revision.editVersion, revision.extractedAt, updatedAt),
      result: evaluateComparison({ id, fileName: resume.fileName }, selection, job, profile),
    };
  }

  async tailor(id: string, userId: string, body: unknown, workflowRevision?: string) {
    const parsed = draftInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select a job and confirm the provider before generating.");
    const context = await this.db.$transaction(
      (db) => this.tailoringContext(db, id, userId, parsed.data, workflowRevision), { isolationLevel: "RepeatableRead" },
    );
    const ai = this.provider;
    if (!ai) throw new ServiceUnavailableException("Tailoring is unavailable. Try again when an AI provider is configured.");
    if (ai.name !== parsed.data.provider) throw new ConflictException("The provider changed. Reload and review the transfer.");
    await this.attempts.generation(userId, undefined, Boolean(workflowRevision));
    const { requirements, facts } = context.input;
    const submitted = {
      facts,
      requirements: {
        title: prepareResume(requirements.title),
        requiredSkills: requirements.requiredSkills.map(prepareResume),
        preferredSkills: requirements.preferredSkills.map(prepareResume),
        minimumExperienceYears: requirements.minimumExperienceYears,
      },
    };
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_tailoring`);
    const suggestions = await this.withAccounting(userId, ai, "resume tailoring",
      async (signal) => reviewTailoring(await ai.tailor(submitted, signal), facts),
      "Drafting took too long. Retry Generate draft.",
      "Draft suggestions could not be verified. Retry Generate draft.",
    );
    return { revision: context.token, suggestions, gaps: context.result.gaps };
  }

  async generateLetter(userId: string, body: unknown) {
    const parsed = letterInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Choose a reviewed resume, job, tone and provider consent.");
    const selection = parsed.data;
    const resume = await ownedResume(this.db, selection.resumeId, userId);
    if (!resume) throw missingResume();
    const { profile } = effectiveProfile(resume.analysis);
    const job = "jobId" in selection.job ? await comparisonJob(this.db, userId, selection.job) : null;
    if ("jobId" in selection.job && !job) throw new NotFoundException("The selected job was not found.");
    const pasted = "description" in selection.job ? selection.job : undefined;
    const title = job?.title ?? pasted!.title;
    const description = pasted?.description ?? "";
    const requiredSkills = job?.requiredSkills ?? profile.skills.filter(({ name }) =>
      description.toLowerCase().includes(name.toLowerCase())).map(({ name }) => name);
    const preferredSkills = job?.preferredSkills ?? [];
    const facts = tailoringFacts(profile, requiredSkills, preferredSkills);
    // Include reviewed education and certifications when work evidence is sparse.
    for (const section of sections) {
      for (const fact of profile[section]) {
        const text = prepareResume(fact.name);
        if (facts.length >= 24 || !text || text.includes("[redacted]") ||
            facts.some((existing) => existing.id === `${section}:${fact.id}`)) continue;
        if (section === "education" || section === "certifications" || section === "skills") {
          facts.push({ id: `${section}:${fact.id}`, section: "skills", text });
        }
      }
    }
    if (!facts.length) throw new BadRequestException("Review or add resume facts before generating a letter.");
    const ai = this.provider;
    if (!ai) throw new ServiceUnavailableException("Cover letters are unavailable until an AI provider is configured.");
    if (ai.name !== selection.provider) throw new ConflictException("The provider changed. Reload and review the transfer.");
    await this.attempts.generation(userId);
    const role = prepareResume(title);
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_cover_letter`);
    const suggestions = await this.withAccounting(userId, ai, "cover letter", (signal) => ai.tailor({
      facts, requirements: { title: role, requiredSkills: requiredSkills.map(prepareResume), preferredSkills: preferredSkills.map(prepareResume),
        minimumExperienceYears: job?.minimumExperienceYears ?? null, ...(description && { context: prepareResume(description).slice(0, 4000) }) },
    }, signal, "cover letter").then((output) => reviewTailoring(output, facts)),
    "Cover letter generation timed out. Try again.", "Cover letter evidence could not be verified. Try again.");
    const opening = selection.tone === "warm" ? "Hello," : "Dear hiring team,";
    const closing = selection.tone === "concise" ? "Thank you for your consideration." : "Thank you for reviewing my application. I would welcome the opportunity to discuss my background.";
    const evidence = [...new Set(suggestions.map(({ original }) => original))];
    const letter = [opening, `I am applying for the ${role || "advertised"} role. My resume includes the following relevant background:`,
      evidence.map((fact) => `• ${fact}`).join("\n"), closing, "Sincerely,"].join("\n\n");
    return this.db.coverLetter.create({ data: { userId, resumeId: selection.resumeId, title, body: letter } });
  }

  async saveTailoring(id: string, userId: string, body: unknown) {
    const parsed = saveTailoringInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Accept at least one suggestion before saving.");
    const { revision, suggestions, ...selection } = parsed.data;
    return this.db.$transaction(async (db) => {
      const context = await this.tailoringContext(db, id, userId, selection);
      if (context.token !== revision) throw new ConflictException("The resume or job changed. Generate a fresh draft.");
      const accepted = suggestions.map((suggestion) => {
        const fact = context.input.facts.find(({ id }) => id === suggestion.factId);
        if (!fact || (suggestion.kind === "bullet" && fact.section === "skills")) {
          throw new BadRequestException("A suggestion refers to unavailable evidence.");
        }
        return { ...suggestion, original: fact.text };
      });
      const original = await db.resume.findUniqueOrThrow({ where: { id, userId },
        select: { fileName: true, extractedText: true, fileSize: true, format: true, sourceResumeId: true } });
      const { extraction, extractedAt, editVersion, edits } = context.revision;
      return db.resume.create({
        data: {
          userId, sourceResumeId: original.sourceResumeId ?? id,
          fileName: original.fileName, extractedText: original.extractedText, fileSize: original.fileSize, format: original.format,
          tailoring: { jobTitle: context.job.title, suggestions: accepted },
          analysis: { create: { extraction: extraction ?? Prisma.DbNull, edits: edits ?? Prisma.DbNull, extractedAt, editVersion } },
        },
        select: { id: true },
      });
    }, { isolationLevel: "RepeatableRead" });
  }

  async practice(userId: string, body: unknown, mode?: PracticeMode, workflowRevision?: string) {
    const parsed = practiceInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Select a resume, a job, and up to two distinct projects.");
    const selection = parsed.data;
    const [resume, job] = await Promise.all([
      ownedResume(this.db, selection.resumeId, userId),
      comparisonJob(this.db, userId, selection),
    ]);
    if (!resume || !job) throw new NotFoundException("The selected resume or job was not found.");
    if (workflowRevision) requireWorkflowRevision(workflowRevision, selection.resumeId, selection.jobId, resume, job);
    const { profile } = effectiveProfile(resume.analysis);
    const projects = selection.projectIds.map((id) => {
      const project = profile.projects.find((entry) => entry.id === id);
      if (!project) throw new NotFoundException("A selected project was not found in this resume. Reload its profile.");
      return project;
    });

    const ai = this.provider;
    if (!ai) throw new ServiceUnavailableException("Interview practice is unavailable right now. Try again later.");
    if (ai.name !== selection.provider) {
      throw new ConflictException("The provider changed. Reload the page and review the transfer before trying again.");
    }

    if (ai.name === "gemini" && (selection.jobSource === "sample" || ("practice" in job && job.practice))) {
      throw new UnprocessableEntityException("Choose a saved or live job for AI interview practice.");
    }

    const facts: PracticeFact[] = [
      { kind: "role" as const, label: practiceText(job.title) || "Selected role" },
      ...job.requiredSkills.map((label): PracticeFact => ({ kind: "required", label: practiceText(label) })),
      ...job.preferredSkills.map((label): PracticeFact => ({ kind: "preferred", label: practiceText(label) })),
    ].filter(({ label }) => label);
    if (job.minimumExperienceYears !== null) {
      facts.push({ kind: "experience", label: `Minimum experience in years: ${job.minimumExperienceYears}` });
    }
    for (const project of projects) {
      facts.push({
        kind: "project",
        label: practiceText(project.name) || "Selected project",
        details: project.details ? practiceText(project.details) || undefined : undefined,
      });
    }

    await this.attempts.generation(userId, undefined, Boolean(workflowRevision));
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_interview`);
    const jobFacts = facts.filter(({ kind }) => kind !== "project");
    const company = job.company && practiceText(job.company);
    if (company) jobFacts[0] = { ...jobFacts[0], label: `${jobFacts[0].label} at ${company}` };
    if (job.description) jobFacts[0] = { ...jobFacts[0], details: practiceText(job.description).slice(0, 600) };
    const reviewed = [...projects, ...profile.skills.slice(0, 20), ...profile.workExperience.slice(0, 5), ...profile.internships.slice(0, 5)];
    const resumeFacts = reviewed.flatMap(({ name, details }): PracticeFact[] => {
      const label = practiceText(name).slice(0, 160);
      return label ? [{ kind: "project", label, details: details ? practiceText(details).slice(0, 600) : undefined }] : [];
    });
    const questions = await this.withAccounting(userId, ai, "interview practice",
      async (signal) => ai.groundedInterview ? ai.groundedInterview(jobFacts, resumeFacts, signal, mode) :
        reviewPractice(await ai.interviewPractice(facts, signal, mode), facts, mode),
      "Interview practice is unavailable right now. Try again later.",
      "Interview practice is unavailable right now. Try again later.",
    );
    return { questions, role: facts[0].label };
  }

  async careerLearningPlans(userId: string, skills: string[]) {
    const ai = this.provider;
    if (!ai?.learningPlans) throw new ServiceUnavailableException("Career learning plans are unavailable right now. Try again later.");
    await this.attempts.generation(userId);
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_career`);
    return this.withAccounting(userId, ai, "career guidance",
      (signal) => ai.learningPlans!(skills, signal),
      "Career learning plans are unavailable right now. Try again later.",
      "Career learning plans are unavailable right now. Try again later.");
  }

  async careerRoadmap(userId: string, provider: string, context: CareerContext, allowanceReserved = false) {
    const ai = this.provider;
    if (!ai) throw new ServiceUnavailableException("Career guidance is unavailable. Your saved goals and plans are still available.");
    if (ai.name !== provider) throw new ConflictException("The provider changed. Preview the context again.");
    await this.attempts.generation(userId, undefined, allowanceReserved);
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_career`);
    return this.withAccounting(userId, ai, "career guidance",
      async (signal) => {
        if (!ai.learningPlans) return reviewRoadmap(await ai.careerRoadmap(context, signal), context);
        const evidence = context.evidence.slice(0, Math.min(3, Math.floor(context.weeklyMinutes / 5)));
        const plans = await ai.learningPlans(evidence.map(({ topic }) => practiceText(topic)), signal);
        return evidence.map(({ kind, topic, source }, index) => ({
          title: topic, task: plans[index].join(" ").slice(0, 450),
          minutes: Math.min(90, Math.floor(context.weeklyMinutes / evidence.length)),
          evidence: { kind, topic, source }, resourceIds: [],
        }));
      },
      "Career guidance timed out. Try again with your current selection.",
      "Career guidance could not be verified. Try again with your current selection.",
    );
  }

  async evaluateMock(userId: string, provider: string, input: AssessmentInput, total: number, skipped: number) {
    if (!input.answers.length) return reviewAssessment({ answers: [] }, input, total, skipped);
    const ai = this.provider;
    if (!ai) throw new ServiceUnavailableException("Evaluation is unavailable. Your answers are saved.");
    if (ai.name !== provider) throw new ConflictException("The provider changed. Reload and review the data transfer.");
    await this.attempts.generation(userId);
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_mock_feedback`);
    return this.withAccounting(userId, ai, "mock interview evaluation",
      async (signal) => reviewAssessment(await ai.evaluateMock(input, signal), input, total, skipped),
      "Evaluation timed out. Your answers are saved. Try again.",
      "Evaluation could not be verified. Your answers are saved. Try again.",
    );
  }

  private extract(userId: string, provider: ResumeAiProvider, text: string, originalText: string) {
    return this.withAccounting(userId, provider, "resume analysis",
      async (signal) => {
        const output = await provider.extract(text, signal);
        try {
          const { extraction, unsupported } = verifyExtractionEvidence(output, text, originalText);
          countUnsupported(unsupported);
          return extraction;
        } catch (error) {
          if (error instanceof ExtractionSchemaError) {
            this.logger.warn(`Resume analysis from ${provider.name} did not match schema v1 in: ${error.invalidFields.join(", ")}. Check the response schema and prompt.`);
          }
          throw error;
        }
      },
      "Analysis took too long. Try again. Your saved profile is still available.",
      "Analysis could not be generated. Try again. Your saved profile is still available.",
    );
  }

  async editorial(id: string, userId: string, body: unknown) {
    const resume = await this.db.resume.findUnique({
      where: { id, userId }, select: { extractedText: true, analysis: { select: savedFields } },
    });
    if (!resume) throw missingResume();
    const input = generationSchema.safeParse(body);
    if (!input.success) throw new BadRequestException("Confirm editorial feedback before requesting it.");
    const ai = this.provider;
    if (!ai) throw new ServiceUnavailableException("Editorial feedback is disabled. The quality rubric is still available.");
    if (ai.name !== input.data.provider) throw new ConflictException("The provider changed. Reload and review the transfer.");
    const { profile } = review(resume.analysis?.extraction, resume.analysis?.edits);
    const options = editorialOptions(resume.extractedText, profile);
    if (!options.length) return { suggestions: [], editVersion: resume.analysis?.editVersion ?? 0 };
    await this.attempts.generation(userId);
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_editorial`);
    const suggestions = await this.withAccounting(userId, ai, "resume editorial review",
      async (signal) => selectEditorial(await ai.editorial(options.map(({ id, kind, original }) => ({ id, kind, excerpt: original })), signal), options),
      "Editorial feedback timed out. Try again.",
      "Editorial feedback could not be verified. Try again.",
    );
    return { suggestions, editVersion: resume.analysis?.editVersion ?? 0 };
  }

  jobAnalysisProvider() {
    return this.provider?.name ?? "disabled";
  }

  async analyzeJob(userId: string, body: unknown) {
    const parsed = jobAnalysisRequest.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Enter a job description of up to 20,000 characters and confirm provider access.");
    const ai = this.provider;
    if (!ai) throw new ServiceUnavailableException("Job analysis is disabled. Enter the requirements manually.");
    const { description, provider } = parsed.data;
    if (provider !== ai.name) throw new ConflictException("The provider changed. Reload and review the transfer.");
    await this.attempts.generation(userId);
    await recordPrivacyEvent(this.db, userId, `consent_${ai.name}_job`);
    return this.withAccounting(userId, ai, "job description analysis",
      async (signal) => verifyJobDraft(await ai.analyzeJob(description, signal), description),
      "Job analysis timed out. Retry or enter the requirements manually.",
      "Job analysis returned an unusable result. Retry or enter the requirements manually.",
    );
  }

  private withAccounting<T>(userId: string, provider: ResumeAiProvider, task: AiTask,
    run: (signal: AbortSignal) => Promise<T>, timeoutMessage: string, failureMessage: string) {
    return accountProvider(this.db, this.config, { userId, provider: provider.name, task },
      () => this.withProvider(async (signal) => {
        try {
          return await run(signal);
        } catch (error) {
          captureProviderFailure(error);
          throw error;
        }
      }, timeoutMessage, failureMessage));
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
