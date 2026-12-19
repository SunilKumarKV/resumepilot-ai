# PR 37 release candidate evidence

## Scope and environment

Candidate base `eeac32f` (PR 36 merged), with the billing worker and queue
fixture isolation changes in this PR. Previous release `87b6db2` (PR 35).
Verification ran locally on macOS x86-64 with Node 24.23.0, pnpm 11.0.3,
Playwright Chromium and disposable PostgreSQL 16.14 databases under Docker.
pgvector 0.8.2 was enabled for the browser and database-restore drills. The
API and worker used fake providers or controlled transport mocks. Hosted
Stripe, Razorpay, and Gemini were outside the local evidence.

| Check | Local result |
| --- | --- |
| Frozen-lockfile install, lint, type checks, production builds and diff check | Pass |
| API and web tests | Pass, 103 API and 8 web |
| Browser tests | Pass, 27 Playwright specs |
| Fresh PostgreSQL and existing schema | Pass. Applied 28 migrations to a fresh database. The upgrade applied the PR 36 migration to a PR 35 database containing a synthetic account, which remained intact without a subscription row. |
| API container and Compose | Pass locally. Built the API image, checked liveness and readiness against the restored database, and validated the Compose configuration. |
| Fake-provider evaluation | Pass. Expected fields, missing information, unsupported excerpts and malformed schema rejection. |
| Private workflow | Pass. Synthetic PDF upload, background analysis, live job search, comparison, save, export and cross-account 404s. Private responses used `private, no-store`. |
| Sharing and billing | Pass locally. A signed-out recipient could open a pinned saved version until revocation. Fake billing exercised quota, signed activation, and cancellation. |
| Admin and authentication | Pass locally. Candidate and coordinator denial, admin actions, session revocation, and account isolation. |
| Monitoring redaction | Pass in configured transport mocks and local process log inspection. No synthetic resume marker, session token, database password, or candidate password appeared in captured load logs. Actual hosted transport was unverified. |

Concurrent queue fixtures caused the full suite to intermittently claim
another test's job. Tests that explicitly advance resume analysis now run in
one process. The hosted-path defect was separate. A configured billing worker
could reserve events for a disabled provider. The worker now filters claims and
exhaustion updates by enabled provider. The regression inserts an eligible
disabled-provider event and verifies that it remains untouched.

See the [operations runbook](release-operations.md) for the commands and
predeclared load thresholds. PR 36's [GitHub Actions run](https://github.com/SunilKumarKV/resumepilot-ai/actions/runs/50440882524) passed before merge.

## Local load and recovery

All provisional local thresholds passed across 500 synthetic listings. The
harness used the shared PostgreSQL limiter and a single fake-provider worker.

| Phase | Requests | Search p95 | Dashboard p95 | Enqueue p95 | Status p95 | Unexpected errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Steady, 4 clients over 10 s | 332 | 24 ms | 45 ms | 242 ms | 16 ms | 0/332 (0%) |
| Stress, 12 clients over 8 s | 1,431 | 35 ms | 65 ms | 327 ms | 20 ms | 0/1,431 (0%) |

The separate five-request limit burst returned two expected 429 responses
and accepted three requests. The observed queue peaked at 15 and drained in
2.272 seconds after the worker resumed. All 19 accepted jobs succeeded once.
In the interruption drill, a killed worker left an abandoned claim. After
advancing the test lease, restart recovered it in 1.552 seconds. Telemetry
recorded one interrupted attempt and one successful attempt, and the resume
received one result. Replays returned the same job ID.

## Local backup, restore, and rollback

- PostgreSQL custom-format backup began at 2026-12-19 04:25:09 UTC. Restore
  began in the same UTC second and `pg_restore` took 1.24 seconds. This measures
  the local restore command for a fresh synthetic snapshot, excluding database
  provisioning and browser smoke time.
- Source and restored row/reference counts matched. The backup recovered
  24 users, 30 resumes with owners, 22 analyses, 3 analysis jobs with source
  references and provider attempts, 8 saved reports with matching owners and
  resumes, 5 applications, 1 placement cell with 2 memberships, 1 resume share,
  and 5 semantic index rows. The test database held no retained subscriptions
  after the synthetic billing spec cleaned up.
- The candidate API and web served readiness, dashboard, the restored report
  and its PDF. Both also worked after rollback to `87b6db2` against the
  migrated database and after redeploying the candidate. The same restored
  report showed 50% in all three observations.
- The single-instance stop/start topology was briefly unavailable. The
  readiness probe observed approximately 6.31 seconds during rollback and
  2.23 seconds during candidate redeploy. Local compatibility passed.
  Zero-downtime rollout did not pass in this topology.

## Staging and release blockers

No authorized staging URL, Render/Vercel operator credentials, deployed worker
identity, or managed backup snapshot was available. Repository inspection found
a proposed Render API and database manifest and Vercel configuration, an
existing build/test workflow, and no staging deployment entry in GitHub.
The checked-in API blueprint has no worker instance.

| Hosted gate | Result | Required evidence |
| --- | --- | --- |
| Deployment identity, HTTPS, liveness and readiness | Blocked | Authorized staging web/API origins and the deployed SHA for both services. |
| Worker and multi-instance operation | Blocked | Provision or identify a worker using the staging database, enqueue a synthetic job, and verify execution, shared limits, and actual replica/ingress configuration. |
| Monitoring and performance | Blocked | Staging monitoring destination, approved synthetic event delivery, and staging workload authorization before measuring thresholds there. |
| Billing sandbox | Blocked separately for Stripe and Razorpay | Each test account needs configured prices/plans, API credentials, signing endpoints and verified hosted checkout and lifecycle events. No live payment was attempted. |
| Managed backup and restore | Blocked | Confirm backup schedule and retention, restore a recent staging backup to an isolated database, and measure recovery time and backup age. |
| Rollback and availability | Blocked | Rehearse authorized staging artifact rollback and monitor availability from the public endpoint. |

Hosted release readiness remains blocked on these gates. Local measurements
apply to this synthetic dataset and topology.
