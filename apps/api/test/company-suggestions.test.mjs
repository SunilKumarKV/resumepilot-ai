import assert from "node:assert/strict";
import test from "node:test";
import { CompanySuggestionsController } from "../dist/jobs/company-suggestions.js";

test("suggestions dedupe by normalized host and never fetch submitted pages", async () => {
  const suggestions = new Map();
  const controller = new CompanySuggestionsController({ companySuggestion: {
    async createMany({ data: [suggestion], skipDuplicates }) {
      assert.equal(skipDuplicates, true);
      if (!suggestions.has(suggestion.host)) suggestions.set(suggestion.host, suggestion);
    },
  } });
  const request = { candidate: { id: "owner" } };
  await controller.suggest(request, { url: "https://www.company.example/careers", displayName: "Example" });
  await controller.suggest(request, { url: "https://COMPANY.example./jobs", displayName: "Another" });
  assert.equal(suggestions.size, 1);
  assert.equal(suggestions.get("company.example").submittedBy, "owner");
  await assert.rejects(controller.suggest(request, { url: "https://jobs.indeed.co.in/posting", displayName: "Example" }), { status: 400 });
});
