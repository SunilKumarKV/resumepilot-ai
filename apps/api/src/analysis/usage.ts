import { z } from "zod";
import { modelName } from "./prompt-registry.js";

const tokens = z.number().int().min(0).max(2_147_483_647);
const rate = z.number().min(0).max(100_000);
export const modelRates = z.record(modelName, z.strictObject({ input: rate, output: rate, cachedInput: rate.optional() }));
type Rates = z.infer<typeof modelRates>;
export type Usage = ReturnType<typeof readUsage>;

export function readUsage(raw: unknown) {
  const data = raw && typeof raw === "object" && "usageMetadata" in raw ? raw.usageMetadata : null;
  const source: Record<string, unknown> = data && typeof data === "object" ? data as Record<string, unknown> : {};
  const number = (field: string) => tokens.safeParse(source[field]).data ?? null;
  return {
    inputTokens: number("promptTokenCount"), outputTokens: number("candidatesTokenCount"),
    thinkingTokens: number("thoughtsTokenCount"), cachedInputTokens: number("cachedContentTokenCount"),
    totalTokens: number("totalTokenCount"),
  };
}

export function estimateCost(model: string, usage: Usage, rates: Rates) {
  const price = rates[model];
  const { inputTokens, outputTokens, thinkingTokens, cachedInputTokens, totalTokens } = usage;
  if (!price || inputTokens === null || outputTokens === null) return null;
  const cached = cachedInputTokens ?? 0;
  const output = outputTokens + (thinkingTokens ?? 0);
  if (cached > inputTokens || (cached > 0 && price.cachedInput === undefined) ||
      (totalTokens !== null && totalTokens !== inputTokens + output)) return null;
  const estimate = ((inputTokens - cached) * price.input + cached * (price.cachedInput ?? 0) + output * price.output) / 1_000_000;
  return estimate >= 100_000_000 ? null : Number(estimate.toFixed(12));
}

export class ProviderFailure extends Error {
  constructor(readonly outcome: "transient" | "rejected" | "invalid") { super("Gemini did not return a usable response"); }
}
export type ExtractionOptions = { usage: (usage: Usage) => void };
