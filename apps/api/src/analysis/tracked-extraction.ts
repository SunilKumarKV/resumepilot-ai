import { ConflictException, GatewayTimeoutException, Inject, Injectable, ServiceUnavailableException,
  UnprocessableEntityException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { z } from "zod";
import { API_ENVIRONMENT, type Environment } from "../config/environment.js";
import { DatabaseService } from "../database/database.module.js";
import { sendMonitoring } from "../error-monitor.js";
import type { ResumeAnalysisJob } from "../generated/prisma/client.js";
import { fakeModel, prompts, resumeTask, selectedModel } from "./prompt-registry.js";
import { AI_PROVIDER, GeminiResumeProvider, type ResumeAiProvider } from "./providers.js";
import { prepareResume, verifyExtractionEvidence } from "./schema.js";
import { estimateCost, ProviderFailure, readUsage } from "./usage.js";

const promptVersion = prompts[resumeTask].version;
const digest = (input: unknown) => createHash("sha256").update(JSON.stringify(input)).digest("hex");
export const provenanceSchema = z.strictObject({
  task: z.literal(resumeTask), provider: z.enum(["gemini", "fake"]), model: z.string().max(100),
  promptVersion: z.string().max(50),
});
type Provenance = z.infer<typeof provenanceSchema>;
type Outcome = "succeeded" | "timeout" | "transient" | "rejected" | "invalid";
type Window = { attempts: number; succeeded: number; failures: number; invalid: number; unsupported: number;
  totalDurationMs: number; maxDurationMs: number; cacheHits: number };
const emptyWindow = (): Window => ({
  attempts: 0, succeeded: 0, failures: 0, invalid: 0, unsupported: 0, totalDurationMs: 0, maxDurationMs: 0, cacheHits: 0,
});

export function aggregateMonitoring(window: Window) {
  // Accept only named numeric counters. Nothing from the request, model output or error enters the event.
  return {
    service: "resumepilot-api", event: "ai_worker_summary", task: resumeTask,
    attempts: window.attempts, succeeded: window.succeeded, failures: window.failures,
    invalid: window.invalid, unsupported: window.unsupported, cacheHits: window.cacheHits,
    totalDurationMs: window.totalDurationMs, maxDurationMs: window.maxDurationMs,
    meanDurationMs: window.attempts ? Math.round(window.totalDurationMs / window.attempts) : null,
    at: new Date().toISOString(),
  };
}

export class InvalidAnalysisOutput extends UnprocessableEntityException {
  constructor() { super("The provider returned an invalid or rejected analysis response."); }
}

export function resumeProvenance(env: Environment, provider: "fake" | "gemini"): Provenance {
  return { task: resumeTask, provider, model: provider === "fake" ? fakeModel :
    selectedModel(resumeTask, env.GEMINI_MODEL, env.GEMINI_TASK_MODELS), promptVersion };
}

@Injectable()
export class TrackedExtraction {
  private metrics = emptyWindow();
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly env: Environment,
    @Inject(AI_PROVIDER) private readonly primary: ResumeAiProvider | null,
  ) {}

  fallbackAvailable() {
    return this.primary?.name === "gemini" && Boolean(this.env.GEMINI_RESUME_FALLBACK_MODEL);
  }

  configuration(provider: string, allowFallback: boolean) {
    if (!this.primary || this.primary.name !== provider || (allowFallback && !this.fallbackAvailable())) {
      throw new ConflictException("The approved AI configuration changed. Review the transfer and start again.");
    }
    const primary = resumeProvenance(this.env, this.primary.name);
    const fallback = allowFallback && this.env.GEMINI_RESUME_FALLBACK_MODEL && this.env.GEMINI_API_KEY
      ? { ...primary, model: this.env.GEMINI_RESUME_FALLBACK_MODEL } : null;
    return { key: digest([primary, fallback]), primary, fallback };
  }

  cacheKey(job: ResumeAnalysisJob, ownerId: string, original: string, configKey: string) {
    // Owners never share a resume row. Include the record ID and candidate-edit revision in addition to source text.
    return digest([configKey, ownerId, job.resumeId, job.editVersion, original]);
  }

  cached(stored: unknown, provenance: unknown, original: string) {
    const identity = provenanceSchema.safeParse(provenance);
    if (!identity.success || !stored) return null;
    try {
      const { extraction, unsupported } = verifyExtractionEvidence(stored, prepareResume(original), original);
      return unsupported ? null : { extraction, provenance: identity.data };
    } catch { return null; }
  }

  cacheHit() { this.metrics.cacheHits++; }

  async flush() {
    if (!this.metrics.attempts && !this.metrics.cacheHits) return;
    const window = this.metrics;
    this.metrics = emptyWindow();
    await sendMonitoring(aggregateMonitoring(window));
  }

  async run(job: ResumeAnalysisJob, original: string, config: ReturnType<TrackedExtraction["configuration"]>) {
    if (!this.primary) throw new ConflictException("The analysis provider is disabled.");
    const text = prepareResume(original);
    if (!text) throw new UnprocessableEntityException("No usable resume text after filtering.");
    try {
      return await this.attempt(job, this.primary, config.primary, false, text, original);
    } catch (error) {
      if (!config.fallback || !this.env.GEMINI_API_KEY || !(error instanceof GatewayTimeoutException || error instanceof ServiceUnavailableException)) throw error;
      // At most one approved fallback call per logical job, including retries and reclaimed leases.
      if (await this.db.aiProviderAttempt.count({ where: { jobId: job.id, fallback: true } })) throw error;
      const provider = new GeminiResumeProvider(this.env.GEMINI_API_KEY, config.fallback.model);
      return this.attempt(job, provider, config.fallback, true, text, original);
    }
  }

  private async attempt(job: ResumeAnalysisJob, provider: ResumeAiProvider, provenance: Provenance,
    fallback: boolean, text: string, original: string) {
    const row = await this.db.$transaction(async (tx) => {
      const [held] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM resume_analysis_jobs WHERE id = ${job.id}::uuid AND lease_token = ${job.leaseToken}::uuid
        AND state = 'running' AND lease_until > now() FOR UPDATE`;
      if (!held) throw new ConflictException("Analysis lease expired.");
      return tx.aiProviderAttempt.create({ data: { jobId: job.id, claim: job.attempts, fallback, ...provenance }, select: { id: true } });
    });
    const started = performance.now();
    let usage = readUsage(null);
    let unsupported = 0;
    let outcome: Outcome = "invalid";
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error("Provider deadline")); }, this.env.AI_TIMEOUT_MS);
      });
      const raw = await Promise.race([deadline, provider.extract(text, controller.signal, {
        usage: (counts) => { usage = counts; },
      })]);
      const result = verifyExtractionEvidence(raw, text, original);
      unsupported = result.unsupported;
      outcome = "succeeded";
      return { extraction: result.extraction, provenance };
    } catch (error) {
      if (controller.signal.aborted) {
        outcome = "timeout";
        throw new GatewayTimeoutException("The provider timed out.");
      }
      if (error instanceof ProviderFailure && error.outcome === "transient") {
        outcome = "transient";
        throw new ServiceUnavailableException("The provider is temporarily unavailable.");
      }
      if (error instanceof ProviderFailure && error.outcome === "rejected") outcome = "rejected";
      throw new InvalidAnalysisOutput();
    } finally {
      clearTimeout(timer);
      const durationMs = Math.round(performance.now() - started);
      const written = await this.db.aiProviderAttempt.updateMany({ where: { id: row.id, outcome: "started" },
        data: { outcome, durationMs, ...usage, unsupported, estimatedUsd: estimateCost(provenance.model, usage, this.env.AI_MODEL_RATES_USD) } });
      if (written.count) {
        console.info(JSON.stringify({ event: "ai_call", task: resumeTask, provider: provenance.provider, outcome, durationMs, attempts: 1, unsupported }));
        this.metrics.attempts++;
        this.metrics[outcome === "succeeded" ? "succeeded" : "failures"]++;
        if (outcome === "invalid") this.metrics.invalid++;
        this.metrics.unsupported += unsupported;
        this.metrics.totalDurationMs += durationMs;
        this.metrics.maxDurationMs = Math.max(this.metrics.maxDurationMs, durationMs);
      }
    }
  }
}
