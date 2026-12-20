import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { accountProvider, captureUsage, countUnsupported } from "../dist/analysis/accounted-provider.js";
import { prompts } from "../dist/analysis/prompt-registry.js";
import { GeminiResumeProvider } from "../dist/analysis/providers.js";
import { readUsage } from "../dist/analysis/usage.js";

const env = { GEMINI_MODEL: "gemini-test", GEMINI_TASK_MODELS: {},
  AI_MODEL_RATES_USD: { "gemini-test": { input: 1, output: 2 } } };

for (const [task, { version }] of Object.entries(prompts)) {
  test(`accounting preserves output for ${task}`, async () => {
    const rows = [];
    const db = { aiProviderAttempt: { create: async ({ data }) => rows.push(data) } };
    const output = { privateText: "synthetic unlogged content" };
    const result = await accountProvider(db, env, { userId: "owner", provider: "gemini", task }, async () => {
      captureUsage(readUsage({ usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3, totalTokenCount: 12 } }));
      countUnsupported(2);
      return output;
    });
    assert.equal(result, output);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].promptVersion, version);
    assert.equal(rows[0].outcome, "succeeded");
    assert.equal(rows[0].totalTokens, 12);
    assert.equal(rows[0].estimatedUsd, 0.000015);
    assert.equal(rows[0].unsupported, 2);
    assert.ok(rows[0].durationMs >= 0);
    assert.doesNotMatch(JSON.stringify(rows), /synthetic unlogged content/);
  });
}

test("captures real provider envelope usage with a synthetic response and preserves parsed JSON", async (t) => {
  const payload = { facts: [] };
  const provider = new GeminiResumeProvider("synthetic-test-key", "gemini-test");
  t.mock.method(globalThis, "fetch", async () => Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 11, candidatesTokenCount: 2, totalTokenCount: 13 },
  }));
  const rows = [];
  const db = { aiProviderAttempt: { create: async ({ data }) => rows.push(data) } };
  const original = await provider.analyzeJob("Synthetic description", new AbortController().signal);
  const tracked = await accountProvider(db, env, { userId: "owner", provider: "gemini", task: "job description analysis" },
    () => provider.analyzeJob("Synthetic description", new AbortController().signal));
  assert.deepEqual(tracked, original);
  assert.equal(rows[0].totalTokens, 13);
  assert.equal(rows[0].estimatedUsd, 0.000015);
});

test("telemetry failure leaves the original error and result intact", async () => {
  const rows = [];
  const db = { aiProviderAttempt: { create: async ({ data }) => { rows.push(data); throw new Error("unavailable"); } } };
  const failure = new Error("synthetic original failure");
  const options = { userId: "owner", provider: "fake", task: "resume analysis" };
  await assert.rejects(accountProvider(db, env, options, async () => { throw failure; }), (error) => error === failure);
  assert.equal(await accountProvider(db, env, options, async () => "original"), "original");
  assert.equal(rows[0].outcome, "invalid");
  assert.equal(rows[0].totalTokens, null);
  assert.equal(rows[1].outcome, "succeeded");
});

test("writes owner-scoped attempts to the existing table without fake queue jobs", async () => {
  const { NestFactory } = await import("@nestjs/core");
  const { AppModule } = await import("../dist/app.module.js");
  const { DatabaseService } = await import("../dist/database/database.module.js");
  const { randomUUID } = await import("node:crypto");
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
  try {
    const db = app.get(DatabaseService);
    const user = await db.user.create({ data: { email: `attempt-${randomUUID()}@example.test`, passwordHash: "synthetic-unused" } });
    try {
      await accountProvider(db, env, { userId: user.id, provider: "fake", task: "career guidance" }, async () => ["safe mock"]);
      const row = await db.aiProviderAttempt.findFirstOrThrow({ where: { userId: user.id } });
      assert.equal(row.jobId, null);
      assert.equal(row.task, "career guidance");
      assert.equal(row.totalTokens, null);
    } finally {
      await db.user.delete({ where: { id: user.id } });
    }
    assert.equal(await db.aiProviderAttempt.count({ where: { userId: user.id } }), 0);
  } finally { await app.close(); }
});
