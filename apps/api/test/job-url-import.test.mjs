import assert from "node:assert/strict";
import test from "node:test";
import "reflect-metadata";
import { importJobDraft } from "../dist/jobs/job-url-import.js";
import { fetchJobPage } from "../dist/jobs/url-policy.js";

const listing = "https://example.com/jobs/123";
const page = `<script type="application/ld+json">${JSON.stringify({
  "@type": "JobPosting", title: "Application engineer", hiringOrganization: { name: "Example" },
  description: "Required skills: SQL. " + "details ".repeat(100),
})}</script>`;

test("imports a private review draft with a bounded excerpt from JobPosting data", async () => {
  const visited = [];
  const draft = await importJobDraft(listing, async (url) => {
    visited.push(url.pathname);
    return { url, status: 200, body: url.pathname === "/robots.txt" ? "" : page };
  });
  assert.deepEqual(visited, ["/robots.txt", "/jobs/123"]);
  assert.equal(draft.description.length, 600);
  assert.equal(draft.title, "Application engineer");
  assert.equal(draft.originalUrl, listing);
  assert.equal(draft.importedFromUrl, true);
});

test("denied sites and local addresses are rejected before transport", async () => {
  let reads = 0;
  for (const url of ["https://jobs.linkedin.com/123", "https://indeed.co.in/123", "https://127.0.0.1/123", "https://localhost/123"]) {
    await assert.rejects(importJobDraft(url, async () => { reads++; throw new Error("Unexpected transport call"); }), { status: 422 });
  }
  assert.equal(reads, 0);
});

test("non-posting pages and disallowed robots rules return 422", async () => {
  await assert.rejects(importJobDraft(listing, async (url) => ({
    url, status: 200, body: "<p>This HTML is never used as job data.</p>",
  })), { status: 422 });
  await assert.rejects(importJobDraft(listing, async (url) => {
    assert.equal(url.pathname, "/robots.txt");
    return { url, status: 200, body: "User-agent: ResumePilotBot\nDisallow: /jobs/" };
  }), { status: 422 });
});

test("a redirect to a denied site cannot reach the destination", async () => {
  let reads = 0;
  await assert.rejects(importJobDraft(listing, (url, signal, headers, allowed) =>
    fetchJobPage(url, signal, headers, allowed, async (target) => {
      reads++;
      return target.pathname === "/robots.txt" ? { status: 404, body: "" } :
        { status: 302, body: "", location: "https://linkedin.com/jobs/123" };
    }, async () => [{ address: "93.184.216.34", family: 4 }])), { status: 422 });
  assert.equal(reads, 2);
});


test("oversized pages return a safe 422 before parsing", async () => {
  await assert.rejects(importJobDraft(listing, (url, signal, headers, allowed) =>
    fetchJobPage(url, signal, headers, allowed, async (target) => target.pathname === "/robots.txt"
      ? { status: 404, body: "" }
      : { status: 200, body: page + " ".repeat(1_048_576) },
    async () => [{ address: "93.184.216.34", family: 4 }])), { status: 422 });
});
