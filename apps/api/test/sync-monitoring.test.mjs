import assert from "node:assert/strict";
import test from "node:test";
import { runConfiguredJobSource } from "../dist/jobs/run-all-syncs.js";

test("sync errors report only structured metadata to monitoring", async (t) => {
  const previous = process.env.ERROR_MONITOR_URL;
  process.env.ERROR_MONITOR_URL = "https://monitor.example.test/events";
  t.after(() => {
    if (previous === undefined) delete process.env.ERROR_MONITOR_URL;
    else process.env.ERROR_MONITOR_URL = previous;
  });
  const sent = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(null, { status: 204 });
  });
  const lines = [];
  const failed = await runConfiguredJobSource({}, "fixture", () => { throw new Error("private sentinel"); }, 0,
    (line) => lines.push(JSON.parse(line)));
  assert.equal(failed, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].event, "job_sync_failure");
  assert.equal(lines[0].event, "job_sync");
  assert.equal(typeof lines[0].durationMs, "number");
  assert.doesNotMatch(JSON.stringify([lines, sent]), /private sentinel/);
});
