import assert from "node:assert/strict";
import test from "node:test";
import { careerPageAdapter } from "../dist/jobs/providers/career-page.js";

const board = { id: "example", enabled: true, provider: "career_page", slug: "https://company.example/jobs",
  displayName: "Example", permissionBasis: "company_permission", permissionNote: "Approved fixture." };
const env = { ENABLE_CAREER_PAGE_SYNC: "true", PUBLIC_SITE_URL: "https://resumepilot.example/contact" };
const signal = new AbortController().signal;

test("career pages are opt-in and respect robots before reading a posting", async () => {
  assert.equal(careerPageAdapter(board, {}), null);
  assert.equal(careerPageAdapter({ ...board, permissionNote: "" }, env), null);
  let calls = 0;
  const adapter = careerPageAdapter(board, env, async (url, _signal, headers) => {
    calls++;
    assert.equal(url.pathname, "/robots.txt");
    assert.match(headers["User-Agent"], /ResumePilotBot\/1.0/);
    return { url, status: 200, body: "User-agent: ResumePilotBot\nDisallow: /jobs\n" };
  });
  assert.deepEqual((await adapter.check(signal)).errors, [{ code: "robots_denied" }]);
  assert.equal(calls, 1);
});

test("reads only JSON-LD, handles arrays and graphs, and closes expired postings", async () => {
  const posting = { "@type": "JobPosting", title: "Engineer", url: "/jobs/42", description: "Required skills: SQL",
    jobLocation: { address: { addressLocality: "Pune" } }, validThrough: "2026-01-01" };
  const adapter = careerPageAdapter(board, env, async (url) => ({
    url,
    status: url.pathname === "/robots.txt" ? 404 : 200,
    body: `<h1>Ignored</h1><script type="application/ld+json">${JSON.stringify([
      { "@graph": [posting, { ...posting, url: "/jobs/43", validThrough: "2028-01-01" }] },
    ])}</script>`,
  }), () => new Date("2027-01-01"));
  const result = await adapter.check(signal);
  assert.equal(result.complete, true);
  assert.equal(result.listings[0].status, "closed");
  assert.equal(result.listings[1].listing.location, "Pune");
  assert.deepEqual(result.listings[1].listing.requiredSkills, ["SQL"]);
});

test("complete board snapshots close omitted jobs while partial snapshots leave them open", async () => {
  const { syncJobSource } = await import("../dist/jobs/sync-source.js");
  const writes = [];
  const db = { $transaction: (action) => action({
    $queryRaw: async () => [{ locked: true }],
    campusJob: { count: async () => 0, updateMany: async (query) => writes.push(query) },
    jobSyncRun: { create: async () => ({}) },
  }) };
  const adapter = { source: "Fixture career page", closeMissing: true, check: async () => ({
    listings: [], complete: true, errors: [],
  }) };
  await syncJobSource(db, adapter);
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1].where.externalId, { notIn: [] });
  writes.length = 0;
  await syncJobSource(db, { ...adapter, check: async () => ({ listings: [], complete: false, errors: [{ code: "blocked" }] }) });
  assert.equal(writes.length, 1);
});

test("ignores commented and non-JSON-LD markup and reports invalid JSON-LD as incomplete", async () => {
  const html = '<!-- <script type="application/ld+json">{"@type":"JobPosting","title":"Ignored"}</script> -->' +
    '<script data-note="type=application/ld+json">{"@type":"JobPosting","title":"Ignored"}</script>' +
    '<script type="application/ld+json">{ invalid }</script>';
  const adapter = careerPageAdapter(board, env, async (url) => ({
    url, status: url.pathname === "/robots.txt" ? 404 : 200, body: html,
  }));
  const result = await adapter.check(signal);
  assert.equal(result.complete, false);
  assert.deepEqual(result.listings, []);
  assert.deepEqual(result.errors, [{ code: "invalid_json_ld" }]);
});
