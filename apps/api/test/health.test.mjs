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
  assert.deepEqual(await response.json(), { status });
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
