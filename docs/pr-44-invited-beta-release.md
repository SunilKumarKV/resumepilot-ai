# PR 44 invited placement-cell beta release decision

**Decision: Hold.** Do not invite candidates. No hosted release SHA, operator
confirmation, support contact, or authorized first cohort has been verified.
The local candidate is based on main at
[`6d2b9a99cb40adc2cd81be09c13b6deade60f0e1`](https://github.com/SunilKumarKV/resumepilot-ai/commit/6d2b9a99cb40adc2cd81be09c13b6deade60f0e1),
with this PR's small search-copy and regression-test changes applied. Record
the exact merge SHA and deployed artifact in this report when hosted checks run.

## Playwright release gate follow-up

[PR #84 CI](https://github.com/SunilKumarKV/resumepilot-ai/actions/runs/53121762962)
passed production readiness and failed Playwright (71 passed, 1 failed).
The semantic jobs test waited for the former “Search by meaning” label.
The checkbox stayed in Placement and was renamed to “Include semantic results
when available.” The test now uses the current accessible checkbox name
and still checks hybrid retrieval, match score and evidence, and eligible
source citations.

On 2027-01-01 UTC, the old locator timed out locally on main
`77ad46962128392a690785e099b14f4ae0a5695a` with CI's build settings,
`VERIFY_JOB_VECTOR=true`, `JOB_EMBEDDINGS=fake`, and PostgreSQL 16 with
pgvector 0.8.2. The corrected targeted test passed. The full local
`pnpm test:e2e` run on a freshly migrated disposable database passed all
72 tests with the same feature flags, including the semantic jobs spec.
[PR #85 CI](https://github.com/SunilKumarKV/resumepilot-ai/actions/runs/53122528949)
passed production readiness and finished with the same stale-label failure
(71 passed, 1 failed). Track Linux verification in the
[fix PR checks](https://github.com/SunilKumarKV/resumepilot-ai/pull/86/checks).

The campus-only beta remains on **Hold** with `JOB_EMBEDDINGS=disabled`.
The regression uses fake embeddings in test mode and a disposable
PostgreSQL 16/pgvector database. This does not authorize hosted changes
or enable semantic search for the cohort.

## Proposed scope

- One campus with an approved coordinator. A candidate can sign up, verify
  their email, recover access, upload a PDF or DOCX, review queued resume
  analysis, compare against a private or eligible campus job, save and export
  a report, and track an application. Only the candidate can authorize a report
  summary for their cell. Coordinators can publish listings, issue email-bound
  invitations, and read explicitly shared summaries while access remains valid.
- Use **coordinator-published campus listings**. The cell, authorized
  coordinator, eligible listings and coordinator-provided application URLs
  are pending confirmation. The coordinator must confirm which jobs are open
  and that the original application instructions are accurate. A synthetic
  campus listing is local evidence only.
- Keep `BILLING_MODE=disabled` and `JOB_EMBEDDINGS=disabled`. Settings may
  show allowance and existing billing history, with paid plans unavailable
  and no checkout offer. Jobs uses keyword filters and saved searches. Semantic
  results are conditional and older hybrid search links fall back to keywords.
- Leave `ENABLE_ADZUNA_SYNC`, `ENABLE_COMPANY_BOARD_SYNC` and
  `ENABLE_CAREER_PAGE_SYNC` off. External feeds are outside the first cohort.
  Expanding scope requires a named provider, written permission to retrieve,
  retain and display its listings, explicit operator activation approval and
  two authorized scheduled runs proving attribution, freshness, closure and
  original application links.
- The operator must confirm `PUBLIC_OPERATOR_NAME`, the monitored
  `PUBLIC_CONTACT_EMAIL`, and privacy and terms review before issuing an
  invitation. Verify that the public contact link works and that someone
  receives and replies to a support test message.

## Hosted launch gates

All rows below are for the **exact hosted candidate SHA and authorized,
isolated staging**. No SHA or staging endpoint was supplied for verification.
Each row requires dated evidence before Go. Keep credentials, candidate
content and invitation links out of the recorded evidence.

| Gate | Status | Owner or dependency and required evidence |
| --- | --- | --- |
| Operator, support, privacy and terms | Blocked | Product operator confirms public identity, working support mailbox and approval of the published privacy and terms. |
| First cell, real jobs and permissions | Blocked | Campus sponsor names the coordinator and authorizes the first cohort. Coordinator demonstrates published open listings with accurate application instructions and confirms a nonmember cannot browse them. |
| Hosted revision, HTTPS and readiness | Blocked | Hosting operator authorizes isolated staging and supplies the pinned deployed SHA. Confirm web TLS, secure cookie and Origin behavior, API liveness and readiness separately from worker health, and API, worker and monitor revision alignment. |
| Verified-email recovery | Blocked | Mail operator supplies approved SMTP and sender plus a synthetic recipient. Redeem a verification email, reset once, sign in and confirm old sessions were revoked. |
| Queued Gemini analysis and candidate journey | Blocked | Hosting and AI operators provide approved Gemini configuration and a synthetic account with approval to send the document. Run signup → PDF or DOCX upload → queued analysis → compare → save → export, including mobile navigation, retry and retained input. |
| Coordinator, candidate and report privacy | Blocked | Campus sponsor and staging operator provision separate coordinator, member and nonmember accounts. Verify access denial, report sharing and revocation, and owner-only exports. |
| Required upload scanner | Blocked | Hosting operator provides a reachable private ClamAV service and approves an outage drill. Confirm a benign upload succeeds, then verify outage yields a retryable failure before persistence. |
| Redacted operational alerts | Blocked | Monitoring operator approves a receiver and worker-stop drill. Capture a redacted alert receipt and confirm the API remained ready while the worker probe failed. |
| Production content and optional integrations | Blocked | Hosting operator verifies no demo routes, assets or fixture records are reachable, and billing, embeddings and external source flags are off. Confirm no checkout is offered and keyword search works on the deployed build. Legacy practice-row filtering is checked locally. |
| Managed restore and rollback | Blocked | Backup operator grants approved snapshot access and isolated restore target. Restore, check counts and references, verify readiness and a report export, then rehearse compatible rollback. Record backup age, recovery time and downtime against the deployed SHA. |

External-feed sync is not a gate for the campus-only cohort. Reassess scope if
the coordinator cannot provide eligible live campus jobs.

## Local evidence

All checks below used synthetic accounts and documents on loopback. The
dedicated Compose project `rp44verify` used PostgreSQL 16 with pgvector.
Committed migrations and the vector schema were applied only to the new
database. PR 44 adds no migration and changes no hosted configuration.
Browser and worker tests used the fake AI provider with the app in test
mode. The separate production-mode database test disabled AI, embeddings,
billing and email delivery to exercise real-data access rules.

| Gate | Status | Local evidence |
| --- | --- | --- |
| Candidate and account journeys | Pass | [Release browser spec](../e2e/release-candidate.spec.mjs) covers synthetic signup, PDF upload, queued worker analysis, private comparison, save and PDF export. [Resume API tests](../apps/api/test/resumes.test.mjs) cover DOCX intake. [Account safety](../e2e/account-safety.spec.mjs) uses the development outbox to verify and reset credentials. |
| Campus listing and private sharing | Pass | [Campus browser spec](../e2e/placement-pilot.spec.mjs) publishes a synthetic listing and checks its application URL, invitation, comparison, sharing and revocation. [Placement API tests](../apps/api/test/placement.test.mjs) cover ownership and cross-cell access. |
| Mobile and recoverable failures | Pass | [Jobs browser spec](../e2e/jobs-candidate-ux.spec.mjs) checks keyboard navigation, mobile sizing, retries and retained job form input. [Analysis progress](../e2e/ai-progress.spec.mjs) checks retry after a safe failure. |
| Legacy practice data and disabled integrations | Pass | [Production-mode regression](../apps/api/test/production-visibility.test.mjs) checks that marked practice and fixture data stay hidden while real reports, applications and exports remain accessible. It also verifies keyword fallback with embeddings disabled and no checkout offers or resumable checkout with billing disabled. |
| Worker, scanner and scheduler | Pass | [Worker operations](../apps/api/test/worker-operations.test.mjs) checks separate worker readiness, single-charge recovery and fail-closed upload behavior. [Scheduler](../apps/api/test/run-all-syncs.test.mjs), [redacted sync events](../apps/api/test/sync-monitoring.test.mjs) and [listing freshness](../e2e/live-source-health.spec.mjs) use fixtures. No external provider was contacted. |
| Local recovery and rollback | Pass | Restored a fresh synthetic snapshot taken at 2027-01-01 09:49:34 UTC to a separate database in 1.746 s. All [runbook counts](../scripts/release-counts.sql) matched, including 7 users, 7 resumes, 2 campus memberships, 1 application and 1 saved report with valid owner and resume references. Both builds served the same 50% score and PDF. The stop/start cutover to the previous build lost readiness for 6.928 s (56 failed probes) and redeploying the candidate lost readiness for 7.748 s (63 failed probes). These are local timings. |
| Build, modes and dependencies | Pass | Frozen install, lint, type checks, API and web builds, the roadmap checker and `git diff --check` passed. The [production verifier](../scripts/verify-production-ready.mjs) passed public metadata, sample-route and asset restrictions, API guards, staging noindex, worker readiness separation and security headers. The high-severity production audit found no advisories. |

The isolated rerun passed 30 API tests, 36 web tests and nine Playwright
checks. The initial shared-database run hit an account export 500 and the
worker-stoppage assertion failed with a browser worker active. The production
visibility test passed on its own, and the full API selection passed on a
separate freshly migrated database without changing timeouts or assertions.

### Reproduce the focused checks

Use the disposable setup in the [release operations runbook](release-operations.md).
After `pnpm install --frozen-lockfile`, apply `db:deploy` and `db:vector` to
each disposable database. Provision practice seeds only for the test-mode
browser database. Keep the API test database separate from the browser worker.

- From `apps/api`, run `node --test --test-concurrency=1 test/{production-visibility,production-fixtures,worker-operations,placement,account-lifecycle,resumes,ai-production-config,run-all-syncs,sync-monitoring}.test.mjs` in a shell that expands braces.
- Build for the browser configuration in `scripts/test-e2e.mjs` and run
  `pnpm exec playwright test release-candidate.spec.mjs placement-pilot.spec.mjs jobs-candidate-ux.spec.mjs ai-progress.spec.mjs live-source-health.spec.mjs account-safety.spec.mjs`.
- Run `pnpm --filter @resumepilot/web test`,
  `node scripts/verify-production-ready.mjs` and
  `pnpm audit --prod --audit-level=high` from the root.

Before changing the decision, complete the hosted gates against the exact
candidate and obtain separate authorization to invite the named cohort.
Use the [launch checklist](launch-checklist.md) and
[PR 43 evidence](pr-43-operations-evidence.md) for prerequisites. The earlier
local rehearsal does not establish a hosted outcome.
