# Release operations

## Bounded local performance protocol

Record the commit and runtime before running. Use synthetic accounts and a new disposable PostgreSQL database. Use fake AI, disable billing and mail, and point all HTTP traffic to loopback. The load harness provisions its own accounts and checks that its API and database targets are local. Never reuse a database containing real candidate records.

| Phase | Concurrent clients | Request pacing per client | Duration |
| --- | ---: | ---: | ---: |
| Steady | 4 | One search, dashboard, enqueue or status operation every 100 ms plus response time | 10 seconds |
| Stress | 12 | One operation every 40 ms plus response time | 8 seconds |

The worker runs during steady traffic and pauses during the stress phase to measure a bounded queue backlog. Each client submits one logical resume-analysis job and immediately repeats the request with the same ID. The remaining operations rotate job search, dashboard summaries, and owner-only job status. For a bounded rate-limit check, send one burst of five distinct enqueue requests from a dedicated account. Treat 429 as a distinct result, not as a successful response or unexpected failure. The script measures successful-response p95 by operation, unexpected error rate, maximum observed queue depth, and time from worker resume to the last terminal job. Stop if the API target does not pass the disposable loopback checks.

Provisional local thresholds, set before collecting results:

- Successful-response p95 at most 350 ms in steady traffic and 750 ms in stress.
- Unexpected failures below 1% of requests in each phase. The deliberate rate-limit burst should include at least one 429.
- Peak load-fixture queue depth at most 24 active jobs. All accepted load jobs should succeed and drain within 45 seconds after the worker resumes.
- A repeated request keeps the same job ID. Each completed load job has a single accepted result and one provider attempt under the fake provider.

The recovery drill interrupts a claimed job by stopping the local worker and restarting it. The configured lease is shortened on the disposable row after verifying the abandoned state so the drill tests the recovery path without waiting the full production lease. Report any recovery attempts separately from the uninterrupted load batch.

## Local smoke and capacity commands

Use Node from `.nvmrc` and pnpm from the root manifest. Set `DATABASE_URL`
to a disposable database. For CI-equivalent PostgreSQL and pgvector, use
`docker compose -f compose.yaml -f compose.vector.yaml` or the PostgreSQL
image from the CI workflow. Keep hosted billing and external providers disabled.

```bash
pnpm install --frozen-lockfile
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api db:vector
pnpm --filter @resumepilot/api db:seed
pnpm lint
pnpm typecheck
pnpm test
API_INTERNAL_ORIGIN=http://127.0.0.1:44009 pnpm build
pnpm --filter @resumepilot/api ai:evaluate
AI_PROVIDER=fake JOB_EMBEDDINGS=fake VERIFY_JOB_VECTOR=true E2E_API_BASE_URL=http://127.0.0.1:44009 pnpm test:e2e
git diff --check
```

For an upgrade rehearsal, deploy the prior commit's migrations to a separate
database. Insert an existing synthetic account and apply the candidate
migrations. Verify the account still exists and receives the Free default.
Do not reset or reverse migrations on a shared environment.

For capacity testing use a fresh loopback database named `rp37_load` or
`rp37_load_<suffix>`. Apply Prisma migrations, skip the sample seed, and
run the harness when other local suites are idle. It creates 500 live jobs
and unique synthetic candidates, uses the shared PostgreSQL limiter, and
leaves synthetic rows available for inspection. The harness starts its own
API, so local port 44137 must be free.

```bash
pnpm --filter @resumepilot/api db:deploy
node scripts/release-load.mjs
```

## Backup and restore

Create a custom-format dump from a consistent snapshot. Keep the dump in a
protected temporary directory for a disposable test, or in approved encrypted
storage with access and retention controls for real backups. Use the same or a
compatible PostgreSQL and pgvector version on the restore target. Stop all
test writers before comparing source and restored counts.

```bash
backup_dir=$(mktemp -d)
chmod 700 "$backup_dir"

docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -Fc --no-owner --no-privileges "$SOURCE_DB" > "$backup_dir/snapshot.dump"
docker exec "$PG_CONTAINER" createdb -U "$PG_USER" "$RESTORE_DB"
docker exec -i "$PG_CONTAINER" pg_restore -U "$PG_USER" --no-owner --no-privileges --exit-on-error -d "$RESTORE_DB" < "$backup_dir/snapshot.dump"
docker exec -i "$PG_CONTAINER" psql -U "$PG_USER" -d "$SOURCE_DB" -v ON_ERROR_STOP=1 -At < scripts/release-counts.sql > "$backup_dir/source-counts"
docker exec -i "$PG_CONTAINER" psql -U "$PG_USER" -d "$RESTORE_DB" -v ON_ERROR_STOP=1 -At < scripts/release-counts.sql > "$backup_dir/restored-counts"
diff -u "$backup_dir/source-counts" "$backup_dir/restored-counts"
```

The count script expects pgvector search tables as in CI. For intentional
keyword-only deployments, omit the semantic-index count. Record the dump's
snapshot timestamp, restore duration, and observed record and reference
counts. Connect the candidate API to the restored database, check `/health`
and `/ready`, and sign in using a restored synthetic account. Open a saved
report, check the score, and download its PDF. Do not send invitations, bills,
or alerts from restored data. In a hosted recovery, check provider-managed
backup freshness and restore timing against the operational objectives before
routing traffic to the new database.

## Application rollback

Build both commits with `API_INTERNAL_ORIGIN=http://127.0.0.1:44009` for
a local rehearsal. Restore into an isolated loopback database named
`rp37_restore` or `rp37_restore_<suffix>`. Set `DATABASE_URL` to that
database, and set `RP37_SMOKE_EMAIL` and `RP37_SMOKE_PASSWORD` to the restored
synthetic account's credentials. Use unused ports 44009 and 33009.

```bash
node scripts/release-rollback.mjs "$PREVIOUS_BUILD_CHECKOUT"
```

The runner starts the candidate API and web build, verifies the restored
report, swaps both services to the previous build on the migrated schema, then
redeploys the candidate. It polls through the web proxy during each swap.
The local stop/start topology can produce downtime. Its results cannot
establish hosted rolling-deployment behavior.

The Render staging API uses Gemini. Set `GEMINI_API_KEY` in the Render
dashboard before deploying. Fake AI is available for isolated local and CI
runs. Production-mode API hosts reject it.

For staging, record the exact deployed SHA for web, API, and worker, check
provider health and HTTPS ingress, and verify worker use of the same database
and disclosure/provider settings. Run browser smoke through staging with an
authorized synthetic account and `E2E_BASE_URL`. Local fixture-only specs
must be repeated using authorized staging fixtures and provider test events.
Use the platform's previous artifacts for rollback and leave additive
migrations applied only if backward compatibility has been verified. Pause
billing reconciliation or other incompatible workers before switching versions
if the rollback would stop processing an enabled capability. If a migration
cannot be read by the previous build, route to a compatible build and
forward-fix the schema instead of reversing it on live data. Observe readiness
through the public URL during cutover and verify report and queued-job behavior
afterward. Verify monitoring delivery with a synthetic event only.

## Production configuration checks

Deploy the API with `DATABASE_URL`, an HTTPS `WEB_ORIGIN` and
`PUBLIC_SITE_URL`, and an `INTERNAL_PROXY_SECRET` of at least 32 characters.
Sessions continue to use the database-backed opaque session tokens.
Choose `AI_PROVIDER`, `JOB_EMBEDDINGS`, and `BILLING_MODE` explicitly.
Gemini requires `GEMINI_API_KEY`. Set staging secrets in the Render
dashboard. The storage path uses the existing database-backed service.

Set `MAIL_DRIVER=smtp` with `SMTP_HOST` and `SMTP_FROM`. If the SMTP
server requires authentication, supply both `SMTP_USER` and
`SMTP_PASSWORD`. An isolated non-email deployment needs
`MAIL_DRIVER=off` and `ALLOW_NO_EMAIL_IN_PRODUCTION=true`. Password reset
and email verification depend on delivery.

Production refuses fake AI, fake embeddings, sandbox or fake billing,
sample content, practice catalog access and fixture ingestion. The former
production overrides no longer grant access. Paid checkout is hidden on
production-mode deployments. The admin **Production readiness** panel
reports configuration and recent sync status without displaying values.

Run `pnpm test:e2e` with a disposable database. It builds the fixture web
app for the test-only loopback API on port 44009. Sample content is
unavailable in indexable, Vercel and Render builds. Production-mode seed,
fixture sync and browser fixture commands refuse to run. The Render API
applies migrations on deploy and its cron runs the configured source sync.

Production filters positively marked records at read time. This includes
practice copies, reports marked as practice or linked to an existing
fixture job, fixture-source applications, sandbox invoices and payments
with a sandbox invoice. Fake subscriptions and subscriptions whose only
recorded invoices are sandbox invoices cannot grant Premium in production.
There is no data migration. Reports without a
practice marker whose fixture job has been deleted, user-entered job
links, and historical artifacts without trusted provenance require manual
review. A campus name or a title is insufficient to identify fixture data.

Run `node scripts/verify-production-ready.mjs` from the repository root.
It builds with synthetic production settings, checks startup validation
in child processes, and checks the local web routes and sitemap with
samples disabled. CI runs this production verifier as a blocking job.

## Client IP rate limits behind Vercel and Render

The web app's external rewrites forward `/api/*` to the Render origin.
Vercel documents forwarding `X-Forwarded-For` with the visitor address.
At Vercel ingress, its request-header documentation describes replacing
customer-supplied forwarding input. Its official IP helper reads `X-Real-IP`,
which Vercel calculates at ingress. A proxy in front of Vercel can change which
address Vercel observes. Render terminates traffic at its own edge and
load balancers, so the API socket peer is infrastructure. The effective
forwarding chain at the deployed API depends on both hosts. These
findings come from documentation and the repository rewrite config.
Hosted header delivery and bucket separation still need verification.
[Vercel request headers](https://vercel.com/docs/headers/request-headers) ·
[Vercel IP helper implementation](https://github.com/vercel/vercel/blob/main/packages/functions/src/headers.ts) ·
[Vercel external rewrites](https://vercel.com/docs/routing/rewrites) ·
[Render ingress](https://render.com/articles/how-render-handles-ddos-attacks)

Next Proxy replaces any incoming `X-Client-IP-Signed` on matched API
requests. On Vercel it signs one syntactically valid
`X-Real-IP` address and a timestamp with HMAC-SHA256, forwarding
the value upstream through the existing rewrite. The API uses the address
only if the signature verifies and the timestamp is neither in the future
nor 60 seconds old. Direct, unsigned, expired or malformed requests use the
existing socket or explicitly trusted-hop fallback. Keep
`TRUSTED_PROXY_HOPS=0` for this deployment unless a separate ingress chain
has been verified. The signed header identifies the IP bucket only.
Cookie sessions, Origin checks and per-account limits remain in force.

Vercel documents a 4 MB Routing Middleware request limit. The signing
matcher covers requests below 4,000,000 bytes with a declared length,
ordinary JSON requests without a length, and bodyless requests with no
body headers. Larger uploads and multipart requests without a known
length keep the direct rewrite and existing IP fallback. This preserves
the 5 MiB file allowance. Do not expand the matcher across those uploads
without verifying the hosting limit.
[Vercel Routing Middleware limits](https://vercel.com/docs/routing-middleware#limits-on-requests)

A loopback Next-to-HTTPS rewrite smoke test verified the signed address
on a small synthetic multipart request and an intact 5 MiB multipart body
through the unsigned route. It also checked that cookies, Origin and the
multipart boundary reached the upstream unchanged.

- Set the same random `INTERNAL_PROXY_SECRET` of at least 32 characters
  on the Vercel web and Render API, separately for each environment.
  Use server-side secret settings only. The production worker also needs
  a valid setting for startup. Apply the API and web together, and keep
  their clocks synchronized. `SESSION_SECRET` remains a warned fallback
  for this release. Remove the old setting after both sides use the new one.
- In authorized staging, verify that two distinct ingress addresses use
  separate login buckets and that forged forwarded headers do not change
  either bucket. Check signed small multipart uploads and a valid 5 MiB
  PDF through the unchanged direct rewrite. Check that signatures and
  secrets stay out of responses and operational logs. Record only
  statuses and aggregate evidence.

## Hosted API, worker, and monitor release

PR 43 adds a Render background worker and a five-minute monitor cron. All
services build from `apps/api/Dockerfile`. The API's pre-deploy step is the
only service that runs `prisma migrate deploy`. The worker checks
`prisma migrate status` before starting the built worker process. The status
check reads migration state and does not apply migrations.

For an authorized staging release, pin the API, worker, monitor and job-sync
cron to the same Git SHA. Keep Render automatic deploys off and use a manual
deploy of the specific commit. Pause the current worker before cutover, let any
running job finish or recover through its existing lease, deploy the API and
confirm its pre-deploy step and `/ready`, then deploy the worker at the same SHA.
Deploy the cron artifacts at that SHA and confirm the worker probe before
enabling the monitor. Use a compatible previous artifact for application
rollback. Do not reverse migrations on a shared database.
[Render deploys](https://render.com/docs/deploys) · [Blueprint reference](https://render.com/docs/blueprint-spec)

The API, worker, and cron services use the same Render staging
`DATABASE_URL` binding. The API and worker share the default Gemini provider
configuration in `resumepilot-staging-ai`. Install the same approved
`GEMINI_API_KEY` on both services and keep `GEMINI_MODEL`,
`GEMINI_TASK_MODELS`, `GEMINI_RESUME_FALLBACK_MODEL`, and `AI_TIMEOUT_MS`
aligned if customized. Use the dashboard to supply secrets and unset manual
values, including new `sync: false` entries on an existing Blueprint. The
worker uses the explicit mail opt-out because it does not send account mail.
The API still requires SMTP. Fake providers, fixture ingestion, and sandbox
billing remain forbidden on production-mode services.
[Render environment settings](https://render.com/docs/configure-environment-variables)

### Launch dependency checks

| Dependency | Configuration | Acceptance check |
| --- | --- | --- |
| HTTPS and session ingress | `PUBLIC_SITE_URL`, `WEB_ORIGIN`, `API_INTERNAL_ORIGIN`, `INTERNAL_PROXY_SECRET`, `WEB_INDEXABLE=false` in staging. Configure `TRUSTED_PROXY_HOPS` and `TRUSTED_PROXY_CIDRS` only for verified ingress. | Check TLS for web and API, confirm the same deployed SHA, verify production cookies and Origin handling through the web proxy, and check staging noindex. |
| Verified-email recovery | API `MAIL_DRIVER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` and paired `SMTP_USER`/`SMTP_PASSWORD` when authentication is required. Port 465 uses TLS and the alternate submission port requires STARTTLS. | Register a synthetic staging account, receive and redeem its verification link, request recovery, use the reset link once, sign in and check that old sessions no longer work. |
| Required upload scanning | API `UPLOAD_SCAN_REQUIRED=true`, `CLAMD_HOST` on a private reachable scanner, `CLAMD_PORT` (3310) and `UPLOAD_SCAN_TIMEOUT_MS` (5000). Never expose the scanner protocol publicly. | Upload a benign synthetic PDF through the web proxy. In an authorized failure drill, disconnect the scanner and confirm the API returns a retryable 503 before it stores a resume. |
| Redacted alerts | `ERROR_MONITOR_URL` on the API, worker and both cron services. Use an approved HTTPS receiver and enable Render notifications for failed cron runs. Set `ANALYSIS_WORKER_MONITOR_ENABLED=true` on the monitor only after worker verification. | Trigger a synthetic API error and an authorized worker outage. Confirm delivery of safe event types and aggregate counters. Check that resume text, prompts, tokens, credentials and raw provider responses are absent. |
| Scheduled job sync | Keep `ENABLE_ADZUNA_SYNC`, `ENABLE_COMPANY_BOARD_SYNC`, and `ENABLE_CAREER_PAGE_SYNC` false until both source and operator authorization exist. Keep `JOB_SYNC_MIN_INTERVAL_MINUTES` and `JOB_LISTING_FRESHNESS_HOURS` aligned with the documented defaults or approved overrides. | Confirm a disabled run logs `skipped` without opening the database. Scope the first authorized staging sync to one approved board. Check the run status and safe counts. Per-source `complete` is success, `partial` and `failed` fail the cron, and interval or lock skips are logged as skipped. [Source activation runbook](real-data.md#first-authorized-staging-sync-with-greenhouse) |
| Dependency release gate | `pnpm audit --prod --audit-level=high` in CI. | A high or critical production finding blocks the check. If a release exception is required, record its advisory ID, rationale, accountable owner, and review date before approval. PR 43 has no exceptions. |

### Worker health and alerts

Keep Render's web health check on `/ready` for database readiness. The
independent `/ready/worker` probe reports only ready or unavailable. Platform
operations shows the heartbeat, queue age, expired claims, and failures
from the last ten minutes to admins. The worker records successful loop
progress at most once per 15 seconds in a reserved operations flag. Render's
`RENDER_GIT_COMMIT` scopes the heartbeat to one release. A healthy worker
on the previous SHA cannot satisfy the candidate's probe. No schema
migration is needed. [Render runtime variables](https://render.com/docs/environment-variables)

The API and monitor use `WORKER_HEARTBEAT_MAX_AGE_SECONDS` and
`ANALYSIS_QUEUE_MAX_AGE_SECONDS`, both defaulting to 600 seconds. An expired
claim, missing or old heartbeat, or runnable job overdue by the configured
threshold makes the worker probe return 503. Jobs delayed by backoff are
reported in queue age but only enter the delay threshold when runnable.
The five-minute monitor also alerts on recent terminal failures. Overlapping
ten-minute failure windows can report the same incident more than once.
The monitor logs only aggregate queue counts, timings and operational
categories. A receiver's delivery and notification routing must be verified
separately.

Run the independent checker with the API image or the local build and a
disposable database.

```bash
ANALYSIS_WORKER_MONITOR_ENABLED=true pnpm --filter @resumepilot/api analysis:check-worker
```

Disable the new monitor during an authorized rollback to an old release
that does not emit a heartbeat. Validate the previous API, worker progress
and report access independently until the monitored release is restored.
