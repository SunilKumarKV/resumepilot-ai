import assert from "node:assert/strict";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";

async function startApp(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  return app.getUrl();
}

async function expectStatus(baseUrl, path, httpStatus, status) {
  const response = await fetch(new URL(path, baseUrl), { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, httpStatus);
  assert.deepEqual(await response.json(), path === "/health" ? { status, ai: { configured: process.env.AI_PROVIDER === "gemini" && Boolean(process.env.GEMINI_API_KEY?.trim()) } } : { status });
}

test("liveness and readiness with migrated PostgreSQL", async (t) => {
  const baseUrl = await startApp(t);
  await expectStatus(baseUrl, "/health", 200, "ok");
  await expectStatus(baseUrl, "/ready", 200, "ready");
});

test("liveness stays available when PostgreSQL is unreachable", async (t) => {
  const databaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgresql://unreachable:unreachable@127.0.0.1:1/unreachable";
  let baseUrl;
  try {
    baseUrl = await startApp(t);
  } finally {
    if (databaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = databaseUrl;
    }
  }

  await expectStatus(baseUrl, "/ready", 503, "unavailable");
  await expectStatus(baseUrl, "/health", 200, "ok");
});

test("host PORT is the default unless API_PORT is explicitly configured", async () => {
  const { API_ENVIRONMENT, EnvironmentModule } = await import("../dist/config/environment.js");
  const originalPort = process.env.PORT;
  const originalApiPort = process.env.API_PORT;

  async function apiPort() {
    const app = await NestFactory.createApplicationContext(EnvironmentModule, { logger: false, abortOnError: false });
    try {
      return app.get(API_ENVIRONMENT).API_PORT;
    } finally {
      await app.close();
    }
  }

  try {
    delete process.env.API_PORT;
    delete process.env.PORT;
    assert.equal(await apiPort(), 4000);
    process.env.PORT = "10000";
    assert.equal(await apiPort(), 10000);
    process.env.API_PORT = "44009";
    assert.equal(await apiPort(), 44009);
  } finally {
    if (originalPort === undefined) delete process.env.PORT;
    else process.env.PORT = originalPort;
    if (originalApiPort === undefined) delete process.env.API_PORT;
    else process.env.API_PORT = originalApiPort;
  }
});

test("Gemini configuration defaults to Flash-Lite and accepts an explicit model and a 120 second deadline", async (t) => {
  const { API_ENVIRONMENT, EnvironmentModule } = await import("../dist/config/environment.js");
  const keys = ["AI_PROVIDER", "AI_TIMEOUT_MS", "GEMINI_API_KEY", "GEMINI_MODEL"];
  const saved = keys.map((key) => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  async function config() {
    const app = await NestFactory.createApplicationContext(EnvironmentModule, { logger: false, abortOnError: false });
    try { return app.get(API_ENVIRONMENT); }
    finally { await app.close(); }
  }

  for (const key of keys) delete process.env[key];
  const defaults = await config();
  assert.equal(defaults.AI_PROVIDER, "disabled");
  assert.equal(defaults.GEMINI_MODEL, "gemini-3.5-flash-lite");
  assert.equal(defaults.AI_TIMEOUT_MS, 90_000);
  Object.assign(process.env, {
    AI_PROVIDER: "gemini", AI_TIMEOUT_MS: "120000", GEMINI_MODEL: " gemini-custom-model ", GEMINI_API_KEY: " test-key ",
  });
  const configured = await config();
  assert.equal(configured.AI_PROVIDER, "gemini");
  assert.equal(configured.AI_TIMEOUT_MS, 120_000);
  assert.equal(configured.GEMINI_MODEL, "gemini-custom-model");
  assert.equal(configured.GEMINI_API_KEY, "test-key");
  process.env.AI_TIMEOUT_MS = "120001";
  await assert.rejects(config(), /Invalid API environment: AI_TIMEOUT_MS/);
});
