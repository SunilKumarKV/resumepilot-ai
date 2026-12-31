import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("seed and fixture sync refuse a production-mode process before connecting", () => {
  for (const script of ["seed.js", "sync-fixture.js"]) {
    const result = spawnSync(process.execPath, [
      fileURLToPath(new URL(`../dist/jobs/${script}`, import.meta.url)), "synthetic.json",
    ], {
      env: { NODE_ENV: "production", DATABASE_URL: "postgresql://local@127.0.0.1:1/fixture",
        ALLOW_FIXTURES_IN_PRODUCTION: "true", JOB_SOURCE_FIXTURES: "true", SHOW_SAMPLE_CONTENT: "true", SHOW_PRACTICE_JOBS: "true" },
      encoding: "utf8", timeout: 5_000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /production.mode/i);
  }
});
