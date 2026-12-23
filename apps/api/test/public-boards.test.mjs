import assert from "node:assert/strict";
import test from "node:test";
import { companyBoardAdapter } from "../dist/jobs/providers/public-boards.js";

const signal = new AbortController().signal;
const jobs = {
  greenhouse: { jobs: [{ id: 42, title: "Engineer", content: "&lt;p&gt;Build tools&lt;/p&gt;", absolute_url: "https://jobs.example.test/42" }] },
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
    assert.equal(result.nextCursor, provider === "smartrecruiters" ? "5" : undefined);
  });
}

test("company adapters require global activation and a recorded decision", () => {
  const company = { ...board, provider: "greenhouse" };
  assert.equal(companyBoardAdapter(company, undefined, {}), null);
  assert.equal(companyBoardAdapter({ ...company, enabled: false }, undefined, env), null);
  assert.equal(companyBoardAdapter({ ...company, permissionNote: "" }, undefined, env), null);
});
