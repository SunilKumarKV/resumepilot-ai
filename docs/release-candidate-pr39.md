# PR 39 release verification

**Invited beta is blocked.** Local release checks passed. Hosted services, managed recovery, and provider activation still require operator verification.

Tested application commit: `d9d4e8fe3a00e03860b289d6204001542eb6aded` on December 19, 2026 UTC. PR 39 adds audit tooling and extends the synthetic browser journey without changing application runtime code. Local environment: macOS x86_64, Node 24.23.0, pnpm 11.0.3, Playwright Chromium, and disposable PostgreSQL 16.14 with pgvector 0.8.2. [CI on the tested main commit passed](https://github.com/SunilKumarKV/resumepilot-ai/actions/runs/50470637964).

| Roadmap status | Count |
| --- | ---: |
| Verified | 172 |
| Implemented but unverified | 5 |
| Partial | 41 |
| Missing | 5 |
| Blocked | 12 |
| Total | 235 |

The [master audit](production-feature-audit.md) records evidence or a named gap for each feature. The [historical audit](production-feature-audit-history.md) preserves the original 85 implemented, 56 partial, 88 missing, and six environment-verification items. The audit checker validates every ID, both sets of totals, and local evidence links.

## Release checks

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Pass |
| Prisma migration deploy | Pass on a fresh database with pgvector and on the PR 37 schema with an existing synthetic account. The account remained after upgrading. |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Pass |
| `pnpm test` | Pass. 107 API and eight web tests. |
| `pnpm test:e2e` | Pass. All 28 local Chromium tests. |
| Fake AI evaluations | Pass. Three extraction fixtures and two workflow evaluation cases. The workflow checks observed zero calls before approval and rejected all three unsupported recipes. |
| `node scripts/check-roadmap.mjs` and `git diff --check` | Pass |

The [extended browser journey](../e2e/preparation.spec.mjs) uploads a synthetic PDF, checks ATS Readiness, completes background analysis, searches a live fixture listing, compares reviewed facts, approves tailoring, saves and exports a revised version, tracks the job using that version, and completes review of the generated interview questions. The [mock interview suite](../e2e/interview-practice.spec.mjs) separately finishes a written session and checks its feedback. The full browser run also covers DOCX intake, revoking share links, private reports, and platform-admin authorization. Local privacy tests cover private cache headers and non-owner access. The worker load test found none of its synthetic private markers in process logs, and monitoring redaction was exercised with mocked transport.

Jobs came from synthetic fixtures. AI used the fake provider. Billing activation used fake signed events, with Stripe and Razorpay mock-transport checks. Neither provider's hosted sandbox was exercised. There was no live Gemini, external feed, or staging run.

## Local load and recovery

The [release runbook](release-operations.md) documents the commands and safety limits. The isolated fake-provider workload passed its provisional p95 limits of 350 ms steady and 750 ms stress, with fewer than 1% unexpected responses required in both phases.

| Phase | Concurrency, duration | Requests | Search p95 | Dashboard p95 | Enqueue p95 | Status p95 | Unexpected |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Steady | 4, 10 s | 332 | 24 ms | 39 ms | 179 ms | 14 ms | 0 |
| Bounded stress | 12, 8 s | 1,510 | 31 ms | 53 ms | 338 ms | 16 ms | 0 |

Queue depth peaked at 15 and drained in 2.06 s. All 19 queued jobs completed with one result each. The separate burst returned two expected rate-limit responses. An abandoned worker claim recovered in 1.54 s with two attempts and one result.

A fresh local dump was taken and restored in the same UTC second, with the restore command taking 1.16 s. Source and restored counts and sampled references matched, including 24 accounts, 30 resumes, eight saved analyses, five applications, and two campus memberships. The restored build signed in, reopened a saved report at 50%, and served its PDF. There were zero billing subscriptions in the snapshot.

The preceding build `b6d1667` ran against the migrated database and reopened the same saved report before redeploying the candidate. The local stop/start procedure recorded 5.65 s of outage on rollback and 1.46 s on redeployment. This rehearsal used local production builds. The previous container-image drill in [PR 37](release-candidate-pr37.md) applies to that commit.

## Before inviting users

| Gate | Dependency and acceptance check |
| --- | --- |
| Hosting and worker | Obtain authorized staging web/API URLs, deploy access, and a supervised worker service. Record the deployed SHA and verify HTTPS, ingress, liveness/readiness, pgvector, and a synthetic queued analysis. Substantiate replica behavior on actual infrastructure before making a scaling claim. |
| Monitoring and upload scanning | Configure the approved monitoring endpoint and production scanner. Observe a synthetic alert with sensitive fields redacted, confirm logs and retention settings in the hosted sink, and verify uploads fail closed when required scanning is unavailable. |
| Managed data recovery | Obtain backup and restore permissions and an actual managed snapshot. Confirm encryption, backup schedule and retention. Restore into an isolated database and record recovery time, backup age, restored references, and a browser smoke result. Rehearse rollback with external probes against the hosted setup. |
| AI and embeddings | Provide an authorized Gemini key, configured model and quota for synthetic evaluations. Record actual schema and grounding results. Confirm managed pgvector availability and approved embedding configuration before enabling hosted hybrid search. |
| External job feed | Obtain explicit permission to display a provider's listings, a feed endpoint, and credentials. Verify attribution, pagination, updates, closure, and scheduled sync. Keep external sync disabled until then. |
| Stripe and Razorpay | Obtain separate sandbox accounts, price or plan IDs, signing secrets, and reachable HTTPS webhook endpoints. For each provider, verify hosted checkout, signed activation, renewal failure, cancellation, and invoice links. Keep live billing disabled until explicitly authorized. |

The audit also tracks persistent career-assistant threads, sourced salary coverage, and drag-and-drop resume reordering as separate product follow-ups. Acceptance requires private resumable threads, dated role and region salary sources, and a reorder interaction with keyboard parity, respectively. JWTs and refresh rotation remain open as specifically named roadmap items. The current browser session flow uses opaque cookies.
