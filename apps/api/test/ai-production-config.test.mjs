import assert from "node:assert/strict";
import test from "node:test";
import { loadEnvironment } from "../dist/config/environment.js";

test("production requires explicit opt-in for test AI", () => {
  const overrides = { NODE_ENV: "production", AI_PROVIDER: "fake", ALLOW_FAKE_AI_IN_PRODUCTION: "false",
    WEB_ORIGIN: "https://example.test", DATABASE_URL: "postgresql://localhost/example",
    BILLING_MODE: "disabled", MAIL_DRIVER: "disabled", RATE_LIMIT_BACKEND: "postgres" };
  const saved = Object.fromEntries(Object.keys(overrides).map((key) => [key, process.env[key]]));
  Object.assign(process.env, overrides);
  try {
    assert.throws(loadEnvironment, /AI_PROVIDER/);
    process.env.ALLOW_FAKE_AI_IN_PRODUCTION = "true";
    assert.equal(loadEnvironment().AI_PROVIDER, "fake");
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
