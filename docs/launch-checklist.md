> The public privacy and terms text needs legal review before launch.

# Launch checklist

## Configure the hosts

- Deployment identity and access. Set `DATABASE_URL`, `WEB_ORIGIN`,
  `PUBLIC_SITE_URL`, and `INTERNAL_PROXY_SECRET`. Set the same server-only
  signing secret on Vercel and Render for each environment. Confirm API, worker and database
  isolation between staging and production.
- Public identity. Set `PUBLIC_OPERATOR_NAME` and `PUBLIC_CONTACT_EMAIL`
  on the web host. `PUBLIC_OPERATOR_ADDRESS` is optional. Confirm
  `WEB_INDEXABLE` is disabled on staging and enable it on the public
  host only after review. Leave `SHOW_SAMPLE_CONTENT` disabled for launch.
- Email. Configure `MAIL_DRIVER`, `SMTP_HOST`, `SMTP_PORT`,
  `SMTP_FROM`, and paired `SMTP_USER` and `SMTP_PASSWORD` when required.
  Test verification and password reset with an authorized staging account.
- AI and embeddings. Configure `AI_PROVIDER`, `GEMINI_API_KEY`,
  `GEMINI_MODEL`, `JOB_EMBEDDINGS`, and `JOB_EMBEDDING_MODEL` on
  the applicable API and worker hosts. Keep the embedding model consistent
  across sync and indexing. If enabled, provision the vector extension
  and run the embedding worker. Check the readiness lag after the first sync.
- Monitoring. Configure `ERROR_MONITOR_URL` for the API and scheduled sync
  host. Use `NEXT_PUBLIC_ERROR_MONITORING` and the web monitoring
  endpoint settings for browser events. Confirm delivery with a synthetic
  error and check that the envelope contains no candidate content.
- Billing and fixtures. Set `BILLING_MODE` explicitly. Keep production
  override flags for test providers and fixture commands disabled.

## Enable job sources

1. Record the operator's permission for each company board or career page.
   Review attribution, link-back and retention conditions and add the
   approved source in Platform operations.
2. Verify the Adzuna licence covers the planned display and retention.
   Configure `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_COUNTRY`,
   and `ADZUNA_LICENSE_CONFIRMED` on the sync host. Configure
   `ADZUNA_KEYWORDS` and `ADZUNA_LOCATION` if using scoped polling.
3. Turn on only the applicable switches among `ENABLE_ADZUNA_SYNC`,
   `ENABLE_COMPANY_BOARD_SYNC`, and `ENABLE_CAREER_PAGE_SYNC`.
   Confirm `JOB_SYNC_MIN_INTERVAL_MINUTES` and
   `JOB_CLOSED_RETENTION_DAYS` match the approved schedule and retention.
4. Use **Run now** for an approved source in isolated staging or run
   `pnpm --filter @resumepilot/api jobs:sync-all` on its configured host.
   Verify attribution and original apply links, check alerts for a
   staging subscription, and confirm embedding lag drains.
5. Repeat the poll and confirm existing listings do not produce duplicate
   notifications. Confirm failed source events reach the error monitor.

## Verify before publishing

- Configure DNS and verify HTTPS certificates for the public web and API
  origins. Verify redirects, noindex on staging, and the canonical URLs,
  robots and sitemap on the public build.
- Review the privacy and terms drafts with legal counsel. Confirm the
  operator name, contact, address, data transfers, retention, source
  permissions, attribution and user rights for the intended jurisdiction.
- Test backup restoration to a disposable database and verify representative
  accounts, listings and saved references. Rehearse rollback using the
  previous release artifact and verify readiness with the migrated schema.
  Follow the [release operations runbook](release-operations.md).
- Run `node scripts/verify-production-ready.mjs`. It uses synthetic
  environment settings and loopback HTTP. Provider, SMTP and job-source
  checks that need external services belong in authorized staging.

## Phase 16 local regression checks

- For local browser tests, run `pnpm test:e2e` with a disposable database.
  The command builds the web app for the isolated browser fixture setup.
- See the [mobile Lighthouse measurements](lighthouse.md#phase-16-public-route-recheck)
  for the decision to retain nonce CSP.
- Run `CSP_SMOKE_URL=http://localhost:33009 node scripts/csp-smoke.mjs`
  against a report-only build. Use `CSP_SMOKE_AUTH=true` with the disposable
  fixture database and fake provider to include signed-in pages.
- Run the [visual sweep](phase-16-qa/README.md) on the same fixture setup.
  The report includes the remaining compact tap targets.
- Run `pnpm --filter @resumepilot/web test:a11y phase-16-routes.spec.mjs`
  for the serious/critical axe gate and the keyboard checks.

## Security verification

- On authorized staging, run the [signed IP and upload checks](release-operations.md#client-ip-rate-limits-behind-vercel-and-render).
- Verify HSTS on HTTPS responses from the published web and API origins. Keep its
  six-month duration and review any hosting-layer header overrides.
- Review the blocking production dependency audit in CI and run
  `pnpm audit --prod --audit-level=high` locally before launch. Remove the
  temporary Prisma overrides when a tested upstream release resolves both advisories.
- Confirm the vulnerability mailbox and enable private GitHub vulnerability
  reporting if the maintainer will use it. See the [security policy](../SECURITY.md).
- The local production verifier covers public, private and shared HTTP responses
  and both CSP modes. Repeat from the real hosts to catch proxy or CDN changes.

## Content Security Policy rollout

Leave `CSP_ENFORCE` unset on the first deployment. Open DevTools Console on staging
and look for CSP report-only violations while testing sign-in, theme changes,
client navigation, resume uploads and shared links. Inspect the rejected directive
and origin locally. Avoid copying full URLs or console dumps into tickets, since
they may include private paths or tokens.

Once the real flows are clear of unexpected violations, set `CSP_ENFORCE=true`
on staging and repeat the checks before enabling it on the live site. Unset it
and redeploy to return to report-only mode. Next.js renders nonce-bearing pages
per request. Avoid caching HTML at the CDN independently of the response headers.

## Invited placement-cell beta

Record an explicit Go or Hold for the pinned candidate using the
[invited-beta gate report](pr-44-invited-beta-release.md). Obtain separate
authorization before deploying to staging or sending invitations.

Review the [Playwright release gate follow-up](pr-44-invited-beta-release.md#playwright-release-gate-follow-up)
for the semantic-search regression. Keep `JOB_EMBEDDINGS=disabled` for the
campus-only cohort.
