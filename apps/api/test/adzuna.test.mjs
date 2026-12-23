import assert from "node:assert/strict";
import test from "node:test";
import { adzunaAdapter } from "../dist/jobs/providers/adzuna.js";

test("Adzuna is off by default and requires a production licence", () => {
  const env = { NODE_ENV: "production", ADZUNA_APP_ID: "fixture", ADZUNA_APP_KEY: "fixture", ADZUNA_COUNTRY: "in" };
  assert.equal(adzunaAdapter(env), null);
  assert.equal(adzunaAdapter({ ...env, ENABLE_ADZUNA_SYNC: "true" }), null);
});

test("Adzuna maps documented India search fields using a fixture transport", async () => {
  const adapter = adzunaAdapter({
    ENABLE_ADZUNA_SYNC: "true", ADZUNA_LICENSE_CONFIRMED: "true", NODE_ENV: "production",
    ADZUNA_APP_ID: "fixture", ADZUNA_APP_KEY: "fixture", ADZUNA_COUNTRY: "in", ADZUNA_KEYWORDS: "developer", ADZUNA_LOCATION: "Pune",
  }, async (input) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/v1/api/jobs/in/search/2");
    assert.equal(url.searchParams.get("where"), "Pune");
    assert.equal(url.searchParams.get("what"), "developer");
    return Response.json({ count: 51, results: [{ id: "51", title: "Engineer", description: "Build tools.",
      created: "2026-01-01T00:00:00Z", redirect_url: "https://example.test/apply", company: { display_name: "Example" } }] });
  });
  const result = await adapter.check(new AbortController().signal, "2");
  assert.equal(result.complete, true);
  assert.equal(result.listings[0].listing.company, "Example");
  assert.equal(result.nextCursor, undefined);
});
