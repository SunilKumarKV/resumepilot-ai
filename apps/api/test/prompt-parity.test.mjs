import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { prompts } from "../dist/analysis/prompt-registry.js";
import { GeminiResumeProvider } from "../dist/analysis/providers.js";

test("resume editorial review keeps its exact pre-migration prompt bytes", async () => {
  const provider = new GeminiResumeProvider("synthetic-key", "gemini-test");
  const instructions = new Map();
  provider.generate = async (task, _input, instruction) => {
    instructions.set(task, instruction);
    return null;
  };
  const signal = new AbortController().signal;
  await Promise.resolve().then(() => provider.editorial([], signal)).catch(() => undefined);
  assert.equal(instructions.get("resume editorial review"), prompts["resume editorial review"].instruction);
  const digest = createHash("sha256").update(instructions.get("resume editorial review")).digest("hex");
  assert.equal(digest, "1c6cb122a706357527bebd18fb4f9265ddd7f65ef74bca6e6a534830d37accd2");
});

test("job description analysis keeps its exact pre-migration prompt bytes", async () => {
  const provider = new GeminiResumeProvider("synthetic-key", "gemini-test");
  const instructions = new Map();
  provider.generate = async (task, _input, instruction) => {
    instructions.set(task, instruction);
    return null;
  };
  const signal = new AbortController().signal;
  await Promise.resolve().then(() => provider.analyzeJob("Example role", signal)).catch(() => undefined);
  assert.equal(instructions.get("job description analysis"), prompts["job description analysis"].instruction);
  const digest = createHash("sha256").update(instructions.get("job description analysis")).digest("hex");
  assert.equal(digest, "bb3e0f970d921c6874a18bb9dbb6f443a6245ea5243bc5541d4621cb8e32f48a");
});

test("project coach keeps its exact pre-migration prompt bytes", async () => {
  const provider = new GeminiResumeProvider("synthetic-key", "gemini-test");
  const instructions = new Map();
  provider.generate = async (task, _input, instruction) => {
    instructions.set(task, instruction);
    return null;
  };
  const signal = new AbortController().signal;
  await Promise.resolve().then(() => provider.draftProject({}, signal)).catch(() => undefined);
  assert.equal(instructions.get("project coach"), prompts["project coach"].instruction);
  const digest = createHash("sha256").update(instructions.get("project coach")).digest("hex");
  assert.equal(digest, "ba85822ff2819292e2db44ecd8e0c7fff54f2af35fc524039606bad9538ccfab");
});

test("career guidance keeps its exact pre-migration prompt bytes", async () => {
  const provider = new GeminiResumeProvider("synthetic-key", "gemini-test");
  const instructions = new Map();
  provider.generate = async (task, _input, instruction) => {
    instructions.set(task, instruction);
    return null;
  };
  const signal = new AbortController().signal;
  await Promise.resolve().then(() => provider.careerRoadmap({ evidence: [] }, signal)).catch(() => undefined);
  assert.equal(instructions.get("career guidance"), prompts["career guidance"].instruction);
  const digest = createHash("sha256").update(instructions.get("career guidance")).digest("hex");
  assert.equal(digest, "4b2f76606a708a68c481fbd6781fd9a590f71060f2c0de7e6b5f68869d3a2632");
});

test("mock interview evaluation keeps its exact pre-migration prompt bytes", async () => {
  const provider = new GeminiResumeProvider("synthetic-key", "gemini-test");
  const instructions = new Map();
  provider.generate = async (task, _input, instruction) => {
    instructions.set(task, instruction);
    return null;
  };
  const signal = new AbortController().signal;
  await Promise.resolve().then(() => provider.evaluateMock({}, signal)).catch(() => undefined);
  assert.equal(instructions.get("mock interview evaluation"), prompts["mock interview evaluation"].instruction);
  const digest = createHash("sha256").update(instructions.get("mock interview evaluation")).digest("hex");
  assert.equal(digest, "71d17b82ebca60b7c26ce6f69460eac7f915d371b84145b33267156cb445712a");
});

test("interview practice keeps its exact pre-migration prompt bytes", async () => {
  const provider = new GeminiResumeProvider("synthetic-key", "gemini-test");
  const instructions = new Map();
  provider.generate = async (task, _input, instruction) => {
    instructions.set(task, instruction);
    return null;
  };
  const signal = new AbortController().signal;
  await Promise.resolve().then(() => provider.interviewPractice([{ kind: "role", label: "Example role" }], signal)).catch(() => undefined);
  assert.equal(instructions.get("interview practice"), prompts["interview practice"].instruction);
  const digest = createHash("sha256").update(instructions.get("interview practice")).digest("hex");
  assert.equal(digest, "9b28f0afe2d87ae7086b5dba288667dd0a72491bb6d4b219c88831e7a67d99af");
});

test("resume tailoring keeps its exact pre-migration prompt bytes", async () => {
  const provider = new GeminiResumeProvider("synthetic-key", "gemini-test");
  const instructions = new Map();
  provider.generate = async (task, _input, instruction) => {
    instructions.set(task, instruction);
    return null;
  };
  const signal = new AbortController().signal;
  await Promise.resolve().then(() => provider.tailor({}, signal)).catch(() => undefined);
  assert.equal(instructions.get("resume tailoring"), prompts["resume tailoring"].instruction);
  const digest = createHash("sha256").update(instructions.get("resume tailoring")).digest("hex");
  assert.equal(digest, "3e97cd302fe8750bd336c484d7c14fc330fa4beea90018278023ef7b21d78d21");
  await provider.tailor({}, signal, "cover letter");
  assert.equal(instructions.get("cover letter"), instructions.get("resume tailoring"));
});

test("all registered tasks have versioned instructions and extraction retains its original bytes", async () => {
  assert.ok(Object.values(prompts).every(({ version, instruction }) => version && instruction));
  const provider = new GeminiResumeProvider("synthetic-key", "gemini-test");
  let observed;
  provider.generate = async (_task, _input, instruction) => { observed = instruction; };
  await provider.extract("Synthetic resume", new AbortController().signal);
  assert.equal(createHash("sha256").update(observed).digest("hex"), "b2f7af3b35b662b6fdbe82057ba9cfa26526e61e373c7b10842aa5d4c50bb9ac");
});
