import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.js";
import { fixtures, unsupportedFixture } from "./fixtures.js";
import { FakeResumeProvider, GeminiResumeProvider } from "../providers.js";
import { fakeModel, prompts, resumeTask, selectedModel } from "../prompt-registry.js";
import { prepareResume, sections, verifyExtractionEvidence } from "../schema.js";
import { taskModels, modelName } from "../prompt-registry.js";

const live = process.argv.slice(2).includes("--gemini");
let provider = new FakeResumeProvider() as FakeResumeProvider | GeminiResumeProvider;
let model = fakeModel;
if (live) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Set GEMINI_API_KEY for an authorized synthetic evaluation.");
  const defaultModel = modelName.parse(process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite");
  const models = taskModels.parse(JSON.parse(process.env.GEMINI_TASK_MODELS ?? "{}"));
  model = selectedModel(resumeTask, defaultModel, models);
  provider = new GeminiResumeProvider(key, defaultModel, models);
}

const results = [];
for (const fixture of fixtures) {
  const text = prepareResume(fixture.text);
  try {
    const raw = await provider.extract(text, AbortSignal.timeout(90_000), { usage: () => undefined });
    const { extraction, unsupported } = verifyExtractionEvidence(raw, text, fixture.text);
    const expectedFields = sections.every((key) => JSON.stringify(extraction[key].map(({ name }) => name).sort()) ===
      JSON.stringify([...fixture.expected[key]].sort()));
    results.push({ fixture: fixture.id, valid: true, expectedFields, unsupported });
  } catch {
    results.push({ fixture: fixture.id, valid: false, expectedFields: false, unsupported: null });
  }
}
const check = verifyExtractionEvidence(unsupportedFixture(), "Skills: Python", "Skills: Python");
const unsupportedRejection = check.unsupported === 2 && check.extraction.skills.length === 0;
let invalidSchemaRejected = false;
try { verifyExtractionEvidence({ skills: [] }, "Skills: Python", "Skills: Python"); }
catch { invalidSchemaRejected = true; }
const passed = unsupportedRejection && invalidSchemaRejected &&
  results.every(({ valid, expectedFields, unsupported }) => valid && expectedFields && unsupported === 0);
console.log(JSON.stringify({
  provider: provider.name, model, promptVersion: prompts[resumeTask].version, results,
  unsupportedRejection, invalidSchemaRejected, passed,
}, null, 2));
if (process.argv.slice(2).includes("--record")) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to record evaluation outcomes.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    await db.aiEvaluationRun.create({ data: {
      task: resumeTask, model, promptVersion: prompts[resumeTask].version, passed,
      successfulFixtures: results.filter((result) => result.valid && result.expectedFields && result.unsupported === 0).length,
      totalFixtures: results.length,
    } });
  } finally { await db.$disconnect(); }
}
if (!passed) process.exitCode = 1;
