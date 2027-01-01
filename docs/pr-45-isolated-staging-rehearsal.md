# PR 45 isolated staging rehearsal

**Decision: Hold.** No isolated staging target or permission to use one was
confirmed. No hosted endpoints, databases, provider services, or backups were
accessed. No deployment, restore, rollback, source activation, or invitation
was attempted.

## Candidate and evidence scope

- Merged code candidate:
  [`77ad46962128392a690785e099b14f4ae0a5695a`](https://github.com/SunilKumarKV/resumepilot-ai/commit/77ad46962128392a690785e099b14f4ae0a5695a).
  [PR #84](https://github.com/SunilKumarKV/resumepilot-ai/pull/84) was merged
  from `ab35ef18ac98b374ae25ca42a07d10dab5ce1b17`. A Git tree diff between
  those commits was empty. Merge confirms the code baseline, while hosted
  release authorization and running artifact identity are still pending.
- Environment for every hosted gate below: **isolated staging, target
  unconfirmed**. No deployed SHA or previous hosted artifact could be
  verified. Assessment recorded at **2027-01-01 09:57 UTC**. Each executed check
  must record its actual UTC time, environment, deployed SHA, owner, result,
  and redacted evidence.
- PR #44's [local results](pr-44-invited-beta-release.md#local-evidence) remain
  evidence for the identical source tree. Their fake provider, development
  mail, disposable restore and stop/start rollback cannot prove hosted
  Gemini, SMTP, managed backup, alert delivery or hosted downtime.

### CI snapshot

At 2027-01-01 09:57 UTC, the [PR #84 CI run](https://github.com/SunilKumarKV/resumepilot-ai/actions/runs/53121762962)
had passed production readiness, the dependency audit, migrations, lint,
type checks, tests, builds, fake-provider evaluation and the Storybook build.
The browser suite was running. Accessibility and visual results were
still pending. The [main CI run for the merged SHA](https://github.com/SunilKumarKV/resumepilot-ai/actions/runs/53122344707)
was also in progress. Neither run was counted as a completed release gate.

## Preflight before any access

1. Obtain written authorization from the hosting operator for the exact
   staging web and API origins, project and service IDs, database binding,
   worker and monitor, approved monitoring receiver, controlled worker and
   scanner outages, snapshot access, separate isolated managed restore target,
   rollback window and stop conditions. Verify from resource IDs that the
   source and restore targets are distinct and that neither is a working
   production or shared staging database. Use scoped host access and provider
   secret settings. Keep connection strings and credentials out of the report.
2. Confirm the operator identity and monitored support mailbox
   (`PUBLIC_OPERATOR_NAME`, `PUBLIC_CONTACT_EMAIL`), acceptance of public
   privacy and terms, and the campus sponsor's written confirmation of the
   cell and coordinator. Obtain an open, real campus job with a usable
   coordinator-provided application link and instructions. Record a
   non-sensitive listing identifier and coordinator signoff.
3. Provision dedicated synthetic coordinator, candidate, and nonmember
   accounts and a synthetic recovery mailbox. Approve sending synthetic test
   documents to Gemini. Confirm billing and embeddings are disabled and
   all external ingestion flags remain false. Keep staging non-indexable.
   For legacy practice data, use a dedicated production-configured disposable
   database with known provenance markers. Use the existing regression
   approach and do not enable production fixture commands or copy real data.
4. Follow [the API, worker and monitor release sequence](release-operations.md#hosted-api-worker-and-monitor-release).
   Pin all artifacts to the approved SHA. Record web, API, worker, monitor
   and cron deploy IDs and the previous compatible artifact. Verify
   the API pre-deploy step is the only migration runner. PR 45 adds no migration.

## Hosted checklist and results

| Gate | Result | Exact dependency and acceptance evidence |
| --- | --- | --- |
| Isolated rehearsal access and change window | Blocked | Hosting and backup operators must confirm the target resource IDs, scoped access, allowed actions and change window. Obtain written approval for staging, its worker and monitor, and the separate managed restore target. |
| Operator, contact and campus job | Blocked | Product operator must confirm the support mailbox and legal copy. Campus sponsor must name the authorized coordinator and confirm a real open listing with usable application instructions. Verify the coordinator's publication and a support test reply. |
| Pinned SHA, HTTPS and health | Blocked | Approved isolated deployment required. Match dashboard SHAs and deploy IDs for every service. Record HTTPS, secure cookie and Origin behavior, API `/health` and `/ready` at 200, and `/ready/worker` separately at 200. Verify a non-indexable web origin. |
| SMTP recovery | Blocked | Approved SMTP configuration, sender and synthetic mailbox required. Verify the sign-up email, reset the password once, confirm token reuse is refused and an older session is invalid. Record status and delivery time only. |
| PDF and DOCX with Gemini | Blocked | Approved Gemini settings on API and worker, synthetic documents and an eligible campus job required. Upload each format, request analysis explicitly, observe queue transitions and successful completion, then compare, save and open the PDF export. Verify mobile navigation and retained form input after an approved recoverable failure. |
| Campus boundaries and share revocation | Blocked | Authorized isolated coordinator, candidate and nonmember accounts required. Verify listing and report isolation, an explicitly shared summary, owner-only PDF access, and denied coordinator access immediately after revocation. |
| Real data and optional integrations | Blocked | Inspect deployed production-mode flags and demonstrate no sample routes or assets, no checkout and working keyword search. In a separately approved disposable database, verify marked practice rows are hidden in lists, totals, direct reads and exports. Record that billing, embeddings and external feed switches are off. |
| Required scanning fails closed | Blocked | Reachable private ClamAV and permission for its controlled outage required. Verify a benign upload succeeds, outage returns a retryable 503 without inserting a resume, and a retry succeeds after restoration. |
| Monitoring delivery and redaction | Blocked | Approved receiver and a controlled staging worker-stop window required. Let the queue age past the configured threshold, verify API readiness remains healthy while worker health reports unavailable, and capture a redacted receiver receipt. Confirm no document, prompt, provider output, token, credential or contact data. Restart and verify one result and one usage charge. |
| Managed backup restore | Blocked | Authorized managed snapshot and separate isolated database required. Record snapshot age and UTC start/end. Compare representative counts and references using the [restore runbook](release-operations.md#backup-and-restore). Point only an isolated instance to the restored database, verify readiness, and open the same saved score and PDF. Record restore duration and time to readiness. |
| Compatible rollback and redeploy | Blocked | Approved previous artifact, schema compatibility and change window required. Use the [rollback runbook](release-operations.md#application-rollback), do not reverse migrations, and capture deployed SHAs before, during and after. Poll web/API readiness, verify worker progress and report access after cutover, and record unavailable intervals and recovery duration. |
| Invitation decision | Blocked | All campus-only gates must pass on the approved release. Obtain separate permission from the operator and campus sponsor before sending invitations. |

Before opening the change window, confirm the candidate CI run has completed.
A missing approval, incomplete check or failure keeps the decision on Hold.
After an authorized drill, leave the approved staging revision and dependency
configuration in place and record any cleanup of dedicated test resources.
