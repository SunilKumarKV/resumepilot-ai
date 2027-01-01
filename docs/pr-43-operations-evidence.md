# PR 43 operations evidence

## Local rehearsal

All data was synthetic. The source and restored databases were newly created
in a dedicated local PostgreSQL 16/pgvector container. No hosted service,
existing database, live job feed, or Gemini endpoint was used. The rollback
artifact was built from `1d4bf9e`, the previous default-branch revision.
PR 43 adds no migration.

| Check | Result | Evidence |
| --- | --- | --- |
| Worker stopped with a queued analysis | Pass | API `/health` and `/ready` stayed 200. `/ready/worker` returned 503 and the independent checker exited 1 with heartbeat and queue-delay categories. |
| Worker restart and replay | Pass | The built worker recovered in 2,056 ms after spawn in the recorded drill. Replaying the request kept one job and one saved result, with one provider attempt and one allowance unit. |
| Verification and account recovery | Pass | The existing local synthetic verification/reset tests passed, including single use and session revocation. Live SMTP delivery was outside the local rehearsal. |
| Scanner unavailable | Pass | With scanning required and no reachable scanner, the synthetic upload returned 503 before a resume row was created. |
| Packaged commands | Pass | The Linux API image started the worker after `prisma migrate status` confirmed the restored schema was current. The packaged probe returned ready for the same revision. The packaged scheduler skipped with all sources disabled. The local image build required temporary DNS overrides for Debian and npm registry hosts. |
| Source schedule | Pass | A disabled scheduler emitted a skip without touching PostgreSQL. Fixture tests covered completed and skipped runs and redacted failure reporting. |
| Production dependency audit | Pass | The blocking production audit reported zero high and zero critical findings. No exceptions. |
| Backup and restore | Pass | A PostgreSQL custom-format snapshot taken at 2027-01-01 04:12:42 UTC restored in 879 ms. Source and restore counts matched across all queries in `scripts/release-counts.sql`. The backup included one candidate, resume, completed analysis and attempt, application, and saved report. Owner and resume references matched. |
| Restored API readiness and report export | Pass | The candidate build signed in on the restored database and opened the saved report and its PDF. The single report retained its original score of 0 throughout the rehearsal. |
| Rollback and redeploy | Pass with downtime | Both the previous and candidate API/web artifacts opened the restored report and PDF. Stop/start rollback had 52 failed readiness probes over 6,050 ms. Redeploying the candidate had 13 failed probes over 1,826 ms. This is a local, non-rolling cutover measurement. |

## Hosted staging

Hosted staging deployment, data access, restore, and dependency testing
require separate authorization. No hosted changes or requests were made
for this work.

| Check | Status | Dependency before verification |
| --- | --- | --- |
| Pinned deploy, HTTPS, release migration and readiness | Blocked | Approval and Render operator access to apply the Blueprint and deploy the API, worker and cron artifacts at the same SHA. For web proxy checks, access to the staging web deployment and its HTTPS origin configuration. |
| Verified-email password recovery | Blocked | Approved SMTP credentials and sender, a staging synthetic recipient and permission to send the verification and reset messages. |
| One queued Gemini analysis | Blocked | Authorized staging deployment and approved Gemini credentials/configuration on both API and worker, plus a synthetic resume and consent to send it to Gemini. |
| Worker outage alert delivered | Blocked | Authorization for a controlled staging worker stop, the approved monitoring receiver and alert routing, and permission to enable the staging monitor. |
| Required scanner failure handling | Blocked | A private ClamAV service reachable by staging, plus permission to exercise a benign upload and a controlled scanner outage. |
| Managed backup restore and rollback | Blocked | Authorized backup operator access to a staging snapshot and a separate isolated restore target, plus approval for a staged rollback or cutover rehearsal. |
| First live source sync | Blocked | A named board and documented written permission to retrieve, retain and display it, plus explicit operator authorization to activate that source and trigger the first staging run. All live source flags remain off in the Blueprint. |

[Release runbook](release-operations.md#hosted-api-worker-and-monitor-release)
