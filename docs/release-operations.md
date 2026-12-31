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
`PUBLIC_SITE_URL`, and a `SESSION_SECRET` of at least 32 characters.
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
