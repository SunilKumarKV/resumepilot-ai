import assert from "node:assert/strict";
import test from "node:test";
import { providerDuplicateLinks } from "../dist/jobs/provider-deduplication.js";

const job = { id: "primary", provider: "company:a", title: "Software Engineer",
  company: "Example, Ltd.", location: "Pune", postingDate: new Date("2026-05-01"),
  applicationUrl: "https://example.test/jobs/42", duplicateOfId: null };
const adzuna = { ...job, id: "secondary", provider: "Adzuna:in" };

test("cross-source exact and case or punctuation variants retain the company primary", () => {
  assert.equal(providerDuplicateLinks([adzuna, job]).get("secondary"), "primary");
  const variant = { ...adzuna, company: "EXAMPLE LTD", title: "software-engineer", applicationUrl: "https://www.example.test/jobs/42?utm_source=demo" };
  assert.equal(providerDuplicateLinks([variant, job]).get("secondary"), "primary");
  assert.equal(providerDuplicateLinks([{ ...adzuna, applicationUrl: "https://www.adzuna.in/redirect/42" }, job]).get("secondary"), "primary");
});

test("different employers, application paths and ambiguous redirects stay separate", () => {
  assert.equal(providerDuplicateLinks([{ ...adzuna, company: "Other Ltd" }, job]).size, 0);
  const other = { ...job, id: "other", provider: "company:b", applicationUrl: "https://example.test/jobs/43" };
  assert.equal(providerDuplicateLinks([other, job]).size, 0);
  assert.equal(providerDuplicateLinks([{ ...adzuna, applicationUrl: "https://www.adzuna.in/redirect/42" }, job, other]).size, 0);
});
