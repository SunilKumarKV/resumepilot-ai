import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { z } from "zod";
import { API_ENVIRONMENT, type Environment } from "../config/environment.js";

export const dimensions = 768;
const semanticGroups: Array<[RegExp, string]> = [
  [/\b(?:help\s*desk|service\s*desk|technical support|it support|tech support)\b/giu, "supportdesk"],
  [/\b(?:front[ -]?end|web ui|user interface developer)\b/giu, "frontend"],
  [/\b(?:qa|quality assurance|software test(?:er|ing))\b/giu, "qachecks"],
  [/\b(?:data analysis|data analytics|data analyst)\b/giu, "analytics"],
];
const ignored = new Set(["and", "the", "a", "to", "in", "for", "at", "of", "with", "we", "you"]);
const usageSchema = z.object({ embedding: z.object({ values: z.array(z.number().finite()).length(dimensions) }) });

export function fakeEmbedding(text: string) {
  const vector = Array<number>(dimensions).fill(0);
  const normalized = semanticGroups.reduce((value, [pattern, label]) => value.replace(pattern, label), text.normalize("NFKC").toLowerCase());
  for (const word of normalized.match(/[\p{L}\p{N}+#]+/gu) ?? []) {
    if (ignored.has(word)) continue;
    const index = createHash("sha256").update(word).digest().readUInt32BE() % dimensions;
    vector[index] += semanticGroups.some(([, label]) => word === label) ? 4 : 1;
  }
  return vector;
}

export function embeddingVersion(env: { JOB_EMBEDDINGS?: string; GEMINI_API_KEY?: string; JOB_EMBEDDING_MODEL?: string }) {
  if (env.JOB_EMBEDDINGS === "fake") return "fake:lexical-synonyms-v1:768";
  return env.JOB_EMBEDDINGS === "gemini" && env.GEMINI_API_KEY?.trim()
    ? `gemini:${env.JOB_EMBEDDING_MODEL ?? "gemini-embedding-2"}:768:v1` : null;
}

@Injectable()
export class Embeddings {
  readonly version: string | null;

  constructor(@Inject(API_ENVIRONMENT) private readonly env: Environment) {
    this.version = embeddingVersion(env);
  }

  async embed(text: string): Promise<number[]> {
    if (!this.version) throw new Error("Embedding provider is disabled");
    if (this.env.JOB_EMBEDDINGS === "fake") {
      const vector = fakeEmbedding(text);
      if (!vector.some(Boolean)) throw new Error("No usable embedding input");
      return vector;
    }
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.env.JOB_EMBEDDING_MODEL}:embedContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": this.env.GEMINI_API_KEY ?? "" },
        body: JSON.stringify({ content: { parts: [{ text }] }, outputDimensionality: dimensions }),
        redirect: "error", signal: AbortSignal.timeout(this.env.JOB_EMBEDDING_TIMEOUT_MS),
      },
    );
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("Embedding provider unavailable");
    }
    const reader = response.body.getReader();
    let bytes = 0;
    const decoder = new TextDecoder();
    let payload = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 64 * 1024) throw new Error("Embedding response exceeded its limit");
        payload += decoder.decode(value, { stream: true });
      }
      const { embedding } = usageSchema.parse(JSON.parse(payload + decoder.decode()));
      if (!embedding.values.some(Boolean) || embedding.values.some((value) => Math.abs(value) > 1e6)) throw new Error("Invalid embedding");
      return embedding.values;
    } finally { await reader.cancel().catch(() => undefined); }
  }
}
