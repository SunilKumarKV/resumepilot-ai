# PR 16 release verification

Base build: `554f7a7` (PR 15A merged). The PR head adds release checks and demo fixtures. All candidate data used for verification was synthetic.

| Roadmap item | Result | Evidence or follow-up |
| --- | --- | --- |
| 01 Registration and sign-in | Pass | API auth tests and browser signup/sign-in. |
| 02 Profiles and target roles | Pass | Profile validation, persistence, and ownership tests. |
| 03 PDF upload and private library | Pass | Browser upload and API file limits, ownership, and deletion. |
| 04 Resume text extraction | Pass | PDF fixtures, readability checks, and invalid document coverage. |
| 05 Structured resume analysis | Pass | Fake-provider extraction, evidence validation, and candidate editing. |
| 06 Job entry and sample catalog | Pass | Private job CRUD, idempotent sample seed, and source labels. |
| 07 Job requirement extraction | Blocked | Requirements are entered manually. Implement and verify extraction and review from pasted job text. |
| 08 Resume and job skill normalization | Pass | Case, aliases, and deduplication in scoring tests. |
| 09 Resume-to-job scoring | Pass | Deterministic scoring and before/after browser comparison. |
| 10 Score explanations | Pass | Component breakdown, evidence, and gap explanations. |
| 11 Missing skill and keyword analysis | Pass | Compare and recommendation parity, required skill gaps. |
| 12 AI-assisted resume improvement recommendations | Blocked | The current gap recommendations are deterministic. Verify any future AI-assisted improvement workflow separately. |
| 13 Bullet point rewrite suggestions | Pass | Project Coach draft, edit, and saved approved bullet. |
| 14 Saved history and version comparison | Pass | Snapshot and PDF stability after editing the resume, with Git explaining the version gain. |
| 15 Placement opportunity tracking | Pass | Campus catalog and scoped invite, comparison, share, revoke, and cross-cell checks. |
| 16 Application status tracking | Pass | Tracking, resume selection, stage persistence, and practice excluded from live counts. |
| 17 Placement progress dashboard | Blocked | The candidate dashboard reports private account activity. Implement and verify the coordinator placement-progress dashboard. |

## Staging verification

**Blocked.** A staging host, deployment credentials, and authorization to deploy were unavailable. No deployed commit, staging URL, migration result, or staging health/readiness response was verified. The checked-in Render pre-deploy command applies migrations and contains no automatic demo seed. The local smoke suite used the fake provider. A live Gemini smoke was outside this verification.

## Invited-beta readiness

**Blocked** pending staging smoke and the operational gaps below.

| Gate | Verification | Follow-up |
| --- | --- | --- |
| Account recovery | Blocked | Implement a verified-email reset flow and test token expiry and session revocation. |
| Resume deletion and retention | Local deletion passes | Document production database and backup retention and verify the deletion lifecycle against that policy. |
| AI data disclosure | Local UI and tests cover consent and provider-specific disclosure | Recheck copy and data handling on the configured hosted provider before inviting candidates. |
| Error monitoring | Blocked | Configure hosted error monitoring with redaction and trigger a synthetic alert to verify delivery. |
| AI usage limits | Local rate limits and deadlines pass | Verify hosted quota and alerting, and use a shared limiter if deploying multiple API instances. |
| Database restore | Local disposable restore only | Run the same restore drill with a staging backup and verify representative records and readiness. |

## Local release checks

Frozen install, fresh and prior-schema migrations, lint, type checks, 55 API tests, both builds, and nine Playwright tests passed. A separate preview build passed the public noindex smoke check. The disposable PostgreSQL restore matched the source counts for users (11), resumes (11), saved analyses (5), and placement cells (1).
