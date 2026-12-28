import { AsyncLocalStorage } from "node:async_hooks";
import { GatewayTimeoutException } from "@nestjs/common";
import type { Environment } from "../config/environment.js";
import type { DatabaseService } from "../database/database.module.js";
import { fakeModel, prompts, selectedModel, type AiTask } from "./prompt-registry.js";
import { estimateCost, ProviderFailure, readUsage, type Usage } from "./usage.js";

type Metrics = { usage: Usage; unsupported: number; failure?: "transient" | "rejected" | "invalid" };
const context = new AsyncLocalStorage<Metrics>();

export function captureUsage(usage: Usage) {
  const current = context.getStore();
  if (current) current.usage = usage;
}

export function countUnsupported(count = 1) {
  const current = context.getStore();
  if (current) current.unsupported += count;
}

export function captureProviderFailure(error: unknown) {
  const current = context.getStore();
  if (current && error instanceof ProviderFailure) current.failure = error.outcome;
}

export async function accountProvider<T>(
  db: Pick<DatabaseService, "aiProviderAttempt">,
  env: Pick<Environment, "GEMINI_MODEL" | "GEMINI_TASK_MODELS" | "AI_MODEL_RATES_USD">,
  options: { userId: string; provider: "fake" | "gemini"; task: AiTask },
  invoke: () => Promise<T>,
): Promise<T> {
  const { userId, provider, task } = options;
  const model = provider === "fake" ? fakeModel : selectedModel(task, env.GEMINI_MODEL, env.GEMINI_TASK_MODELS);
  const metrics: Metrics = { usage: readUsage(null), unsupported: 0 };
  const started = performance.now();
  let outcome = "succeeded";
  try {
    return await context.run(metrics, invoke);
  } catch (error) {
    outcome = error instanceof GatewayTimeoutException ? "timeout" : metrics.failure ?? "invalid";
    throw error;
  } finally {
    const durationMs = Math.max(0, Math.round(performance.now() - started));
    console.info(JSON.stringify({ event: "ai_call", task, provider, outcome, durationMs, attempts: 1, unsupported: metrics.unsupported }));
    await db.aiProviderAttempt.create({ data: {
      userId, task, provider, model, promptVersion: prompts[task].version, claim: 1, outcome,
      durationMs,
      ...metrics.usage, unsupported: metrics.unsupported,
      estimatedUsd: estimateCost(model, metrics.usage, env.AI_MODEL_RATES_USD),
    } }).catch(() => undefined);
  }
}

export function unsupportedEvidence(message: string) {
  countUnsupported();
  return new Error(message);
}
