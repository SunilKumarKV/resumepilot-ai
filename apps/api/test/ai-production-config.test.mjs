import assert from "node:assert/strict";
import test from "node:test";
import { loadEnvironment } from "../dist/config/environment.js";

test("production rejects test AI even with the former opt-in", () => {
  const overrides = { NODE_ENV: "production", AI_PROVIDER: "fake", ALLOW_FAKE_AI_IN_PRODUCTION: "false",
    WEB_ORIGIN: "https://example.test", DATABASE_URL: "postgresql://localhost/example",
    BILLING_MODE: "disabled", MAIL_DRIVER: "off", ALLOW_NO_EMAIL_IN_PRODUCTION: "true", PUBLIC_SITE_URL: "https://example.test", SESSION_SECRET: "synthetic-test-session-secret-000000", JOB_EMBEDDINGS: "disabled", RATE_LIMIT_BACKEND: "postgres" };
  const saved = Object.fromEntries(Object.keys(overrides).map((key) => [key, process.env[key]]));
  Object.assign(process.env, overrides);
  try {
    assert.throws(loadEnvironment, /AI_PROVIDER/);
    process.env.ALLOW_FAKE_AI_IN_PRODUCTION = "true";
    assert.throws(loadEnvironment, /AI_PROVIDER/);
    process.env.NODE_ENV = "test";
    process.env.ALLOW_FAKE_AI_IN_PRODUCTION = "false";
    assert.equal(loadEnvironment().AI_PROVIDER, "fake");
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("generation rejects an account after 60 requests in one daily window", async (t) => {
  const { AttemptLimit, AnalysisRateException } = await import("../dist/accounts/attempt-limit.js");
  const limits = new AttemptLimit({ NODE_ENV: "test", TRUSTED_PROXY_CIDRS: [] }, {}, {});
  let now = 0;
  t.mock.method(Date, "now", () => now);
  for (let index = 0; index < 60; index++) {
    await limits.generation("candidate", undefined, true);
    now += 60_001;
  }
  await assert.rejects(limits.generation("candidate", undefined, true), AnalysisRateException);
  await limits.generation("other-candidate", undefined, true);
  now = 86_400_001;
  await limits.generation("candidate", undefined, true);
});
