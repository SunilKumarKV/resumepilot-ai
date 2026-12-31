import assert from "node:assert/strict";
import test from "node:test";
import { companyBoardAdapter, providerJson } from "../dist/jobs/providers/public-boards.js";

const signal = new AbortController().signal;
const jobs = {
  greenhouse: { meta: { total: 1 }, jobs: [{ id: 42, title: "Engineer", content: "&lt;p&gt;Build tools&lt;/p&gt;", absolute_url: "https://jobs.example.test/42" }] },
  lever: [{ id: "42", text: "Engineer", descriptionPlain: "Build tools", applyUrl: "https://jobs.example.test/42" }],
  ashby: { jobs: [{ isListed: true, title: "Engineer", descriptionPlain: "Build tools", jobUrl: "https://jobs.example.test/42", applyUrl: "https://jobs.example.test/apply" }] },
  smartrecruiters: { totalFound: 102, content: [{ id: "42", name: "Engineer", releasedDate: "2026-01-08T00:00:00Z" }] },
  recruitee: { offers: [{ id: 42, title: "Engineer", description: "<p>Build tools</p>", careers_url: "https://jobs.example.test/42" }] },
};
const board = { id: "registry", slug: "example", displayName: "Example", enabled: true, permissionBasis: "terms_reviewed", permissionNote: "Reviewed." };
const env = { ENABLE_COMPANY_BOARD_SYNC: "true" };

for (const [provider, payload] of Object.entries(jobs)) {
  test(`${provider} maps published jobs using the injected transport`, async () => {
    const adapter = companyBoardAdapter({ ...board, provider }, async (url, options) => {
      assert.equal(new URL(url).protocol, "https:");
      assert.equal(options.redirect, "error");
      if (provider === "smartrecruiters" && new URL(url).pathname.endsWith("/42")) {
        return Response.json({ applyUrl: "https://jobs.example.test/42", jobAd: { sections: { jobDescription: { text: "Build tools" } } } });
      }
      return Response.json(payload);
    }, env);
    assert.equal(adapter.source, "company:registry");
    const result = await adapter.check(signal);
    assert.equal(result.complete, true);
    assert.equal(result.listings[0].listing.title, "Engineer");
    assert.equal(result.listings[0].listing.company, "Example");
    assert.equal(result.nextCursor, provider === "smartrecruiters" ? "100" : undefined);
  });
}

test("company adapters require global activation and a recorded decision", () => {
  const company = { ...board, provider: "greenhouse" };
  assert.equal(companyBoardAdapter(company, undefined, {}), null);
  assert.equal(companyBoardAdapter({ ...company, enabled: false }, undefined, env), null);
  assert.equal(companyBoardAdapter({ ...company, permissionNote: "" }, undefined, env), null);
});

test("SmartRecruiters pages by 100 and retains usable list data when details fail", async () => {
  let active = 0;
  let peak = 0;
  const content = Array.from({ length: 10 }, (_, index) => ({
    id: String(index), name: "Engineer",
    applyUrl: index === 0 ? undefined : `https://jobs.example.test/${index}`,
  }));
  const adapter = companyBoardAdapter({ ...board, provider: "smartrecruiters" }, async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/postings")) {
      assert.equal(url.searchParams.get("limit"), "100");
      assert.equal(url.searchParams.get("offset"), "100");
      return Response.json({ totalFound: 250, content });
    }
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    return new Response(null, { status: 503 });
  }, env);
  const result = await adapter.check(signal, "100");
  assert.equal(peak, 4);
  assert.equal(result.nextCursor, "200");
  assert.equal(result.listings.length, 9);
  assert.deepEqual(result.errors, [{ code: "invalid_listing" }]);
});

test("provider requests respect caller cancellation", async () => {
  const caller = new AbortController();
  await assert.rejects(providerJson("https://jobs.example.test", caller.signal, async (_url, options) => {
    caller.abort(new Error("Sync cancelled"));
    options.signal.throwIfAborted();
  }), /Sync cancelled/);
});

test("provider requests honor the configured timeout", async (context) => {
  const previous = process.env.JOB_PROVIDER_TIMEOUT_MS;
  process.env.JOB_PROVIDER_TIMEOUT_MS = "5";
  context.after(() => {
    if (previous === undefined) delete process.env.JOB_PROVIDER_TIMEOUT_MS;
    else process.env.JOB_PROVIDER_TIMEOUT_MS = previous;
  });
  let timeout;
  await assert.rejects(providerJson("https://jobs.example.test", signal, async (_url, options) => {
    await new Promise((resolve) => setTimeout(resolve, 25));
    timeout = options.signal.reason;
    options.signal.throwIfAborted();
  }), /Job source temporarily unavailable/);
  assert.equal(timeout.name, "TimeoutError");
});
