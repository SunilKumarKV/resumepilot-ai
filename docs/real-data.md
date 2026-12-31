# Company job sources

Apply migrations with `pnpm --filter @resumepilot/api db:deploy`. In Platform operations, register the provider and board slug. Boards start disabled. Choose a permission basis before enabling a board and record the scope, reference, and review date in the note.

| Basis | What to record |
| --- | --- |
| Company permission | The company approval and which board and fields it covers |
| Partner program | The agreement reference and applicable retention, display, and rate limits |
| Terms reviewed | The terms URL, date checked, and the clauses that support the intended use |

The operator is responsible for rights to retain and display listings. These rights received no legal review for ResumePilot. Public API access alone does not establish republication rights.

Set `ENABLE_COMPANY_BOARD_SYNC=true` and run `pnpm --filter @resumepilot/api jobs:sync-company-boards` after building the API. Schedule commands according to the provider and account rate limits. A rate limit response defers the poll when its retry interval exceeds the existing sync retry budget. The command uses each registry row's ID to separate boards and records the sync outcome in the registry.

Disabling or removing a board closes its imported postings and preserves application history. For a purge, disable the board first, pause scheduled syncs, and arrange a database retention review for that board's `company:<registry UUID>` rows and any dependent snapshots before removing their data.

Provider references

- [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html)
- [Lever Postings API](https://github.com/lever/postings-api)
- [Ashby public Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api)
- [SmartRecruiters Posting API](https://developers.smartrecruiters.com/docs/posting-api)
- [Recruitee Careers Site authentication](https://docs.recruitee.com/reference/authentication-1)

## Adzuna

Configure `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, and `ADZUNA_COUNTRY`, then set `ENABLE_ADZUNA_SYNC=true`. The search API documents India as `in`. Optional `ADZUNA_KEYWORDS` and `ADZUNA_LOCATION` constrain the feed. Production requires `ADZUNA_LICENSE_CONFIRMED=true`. Use the same sync command and set its schedule according to the account's licensed limits. On termination, stop the sync and remove Adzuna material as required by the agreement. [API specification](https://developer.adzuna.com/swagger/spec/test2.json) · [Terms](https://developer.adzuna.com/docs/terms_of_service)

Recruitee documents a February 10, 2027 deadline for adding a board-specific Careers API token. Configure `RECRUITEE_CAREERS_TOKEN_<REGISTRY_ID>` with the registry UUID in uppercase and hyphens replaced by underscores. [Token documentation](https://docs.recruitee.com/reference/authentication-1)

Greenhouse's documented ten-second quota is for Harvest. This integration uses the public Job Board API and loads each Greenhouse board once per run. [Harvest rate limits](https://docs.greenhouse.io/harvest.html#rate-limiting) · [Job Board API](https://docs.greenhouse.io/job-board.html)

To remove imported rows for a disabled board, identify its records with
`SELECT id, title FROM campus_jobs WHERE provider = 'company:<registry UUID>' AND cell_id IS NULL;`.
Before deletion, review references in applications, notifications, saved report
snapshots, and backups under the applicable agreement. An operator can delete
the scoped rows after that review. The admin Remove action closes listings and
removes the registry entry while retaining listing history.

Provider requests use a 15-second timeout by default. Set
`JOB_PROVIDER_TIMEOUT_MS` to a positive integer in milliseconds to override it,
up to 60 seconds. The same limit applies to each provider page attempt.
`JOB_SYNC_DEADLINE_MS` controls the overall provider fetch deadline. It defaults
to 600,000 ms (10 minutes) and is capped at 1,800,000 ms (30 minutes).
Provider retries accept Retry-After up to twice the page budget and at most
30 seconds, subject to the overall deadline. Fixture syncs retain their
two-second page and retry limits and 15-second overall deadline. The transaction
keeps its advisory lock through persistence, with 30 seconds added to the
fetch deadline for database work. SmartRecruiters requests
100 listings per page and loads up to four posting details at a time. When
detail requests fail, listings with a usable title and application link can
still be imported from the list response.

## Career-page sources and saved links

In **Platform operations → Company job boards**, choose `career_page` and enter
the exact HTTPS listing or career-page URL. Record the permission basis and
note, then enable the board. Changing a page URL requires disabling the board
first and recording a new permission decision. Use the same disable and purge
process described above. A successful full scan closes postings absent from
that URL. A blocked, failed, or incomplete read leaves earlier postings open.

Set `ENABLE_CAREER_PAGE_SYNC=true` to activate these sources. It defaults to
`false`. Set `PUBLIC_SITE_URL` to the public HTTPS site origin used as contact
information in the `ResumePilotBot/1.0` user agent. Run
`pnpm --filter @resumepilot/api jobs:sync-company-boards` after building the API.
The reader makes one page request per registry entry per run, subject to a
15-second budget and a 1 MiB cap per response. It follows up to three redirects
on the same origin and applies the URL and robots rules to each destination.
The reader checks `robots.txt` first and caches the rules for the run. A 404
or 410 means no rules were published. Other failures block the page read.

The reader extracts only schema.org JobPosting JSON-LD, including entries in
arrays and `@graph`. It stores a short excerpt and explicitly evidenced skills.
Job links and page requests use HTTPS. The transport validates all DNS answers
and pins a public IP for the connection while retaining TLS hostname verification.
LinkedIn, Naukri, Indeed, Glassdoor, AmbitionBox, and their known aliases,
country variants and subdomains are blocked for job-page ingestion. This keeps
those sources outside the project's permitted ingestion scope.

Candidates can submit a career-page suggestion from **Jobs**. The queue accepts
one suggestion per normalized host. Approval in **Platform operations** creates
a disabled board. The administrator must record a permission basis and note
before enabling it. Submission does not retrieve the page.

Saved external jobs are private links and user-entered fields. This applies to
links from the denied platforms and all other websites. The server stores
the link without opening it. The candidate can follow it from their Jobs page.

- [Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309)
- [schema.org JobPosting](https://schema.org/JobPosting)

## Scheduled sync

The Render cron service uses the API Dockerfile and runs every six hours UTC.
The API and cron share the resumepilot-job-sync environment group. All three
source flags default to false. Render serializes runs of a single cron job.
PostgreSQL's per-source advisory lock also prevents overlapping cron, manual,
or worker runs from polling the same source concurrently.

On another host, schedule the following command from the built repository.

    pnpm --filter @resumepilot/api jobs:sync-all

Use the cron expression 0 */6 * * * with the deployment environment. A GitHub
Actions deployment workflow can use that same schedule and deploy-time
credentials. CI tests use synthetic fixtures with real source flags disabled.

[Render cron documentation](https://render.com/docs/cronjobs)

### Intervals and lifecycle

The unified command polls Adzuna first, then company boards, then career pages.
One source failure does not stop the remaining source attempts. The
JOB_SYNC_MIN_INTERVAL_MINUTES default is 360 and the minimum is 15.
Run-now requests use the same source lock and interval. Platform admins can
explicitly bypass the interval and mass-close guard for a single request. The dashboard reports the
last attempt and the most recent result. Updated counts represent refreshed
open listings. Three consecutive failed attempts create an operations audit entry.

A complete snapshot closes previously imported listings missing from the same
source. Partial results and runs with more pages at the 20-page boundary leave
omitted listings open. If at least JOB_MASS_CLOSE_MIN_OPEN listings (default
10, positive integer) were published before the sync, and more than
JOB_MASS_CLOSE_RATIO (default 0.5, accepted range 0.1–1) would close because they
were omitted, the run is marked partial and admin sync status shows
`mass_close_blocked`. Returned listings are still upserted. Explicit provider
closures and past closing dates still apply. Closed or expired jobs leave live discovery. Recorded
applications and reports remain readable. JOB_CLOSED_RETENTION_DAYS defaults
to 90. Cleanup only considers closed provider imports past the retention
window without application, notification, saved-link, saved-search, career-goal,
workflow, report, or duplicate references.

### Cross-source duplicates

Deduplication groups exact normalized company, title, and location values and
checks application host and path plus non-tracking query fields. Available
posting dates must be within two days. A distinct Adzuna redirect can match
one unambiguous company posting when the dates and location also support it.
Company boards and career pages take precedence over Adzuna. Secondary rows
remain available as alternate links on the primary and are excluded from live
discovery. Different companies and ambiguous matches stay separate.

Platform admins can read /admin/job-sync/health for jobs.lastSuccessfulSyncAt
and jobs.openListings. Opening a live provider requires the applicable
permissions and source flags. The tests use synthetic responses.

## Live jobs in the candidate workspace

Jobs opens on live listings. Recommendations opens on live matches and uses a
reviewed resume. The private job-description and saved-link workspaces are
separate from the live catalog. Campus listings remain membership-scoped.
Production hides the practice catalog, copies of practice descriptions and
synthetic feed listings from active job workflows. `SHOW_PRACTICE_JOBS=true` is
an explicit production override. Practice records and saved reports are
retained as history. Local practice jobs are labelled and can be seeded with
`pnpm --filter @resumepilot/api db:seed`.

Filter by company or location text, work mode, employment type, posting date
and source. The posting-date filter uses UTC dates because providers do not
all supply a posting time. The 24-hour option covers today's UTC date. Live
Jobs defaults to newest in the web UI and offers best match when a reviewed
resume is selected. Match sorting uses the existing deterministic score with
newest and listing ID as tie-breakers. Undated listings sort last in newest
order. The page-based API caps a page at 50. Existing cursor consumers keep
their original ordering. Closed listings and secondary duplicates stay out of
discovery.

Cards show the provider, posting date when supplied, and the age of the last
check. The catalog timestamp is the latest completed provider sync. A partial
or failed run does not advance it. The UI explains when no successful run is
available and flags timestamps older than 48 hours. Provider descriptions are
displayed as plain-text excerpts. Application and alternate links open the
stored source destination. Adzuna uses its original redirect and a separate
linked attribution. The public API terms call for commercial licensing for
listings displayed behind sign-in, subject to the account's agreement. Keep
Adzuna off until the account's display, retention and attribution terms are
confirmed. [Adzuna API terms](https://developer.adzuna.com/docs/terms_of_service)

Tracked closed jobs retain the original posting link where it is still
available to the candidate. That destination may have expired on the source
site. An independently saved URL shows closure only when it exactly matches a
listing the candidate is allowed to see. Unknown or unrelated links are stored
as entered and are never fetched. Provider and campus verification in CI uses
synthetic listings. Production provider availability, licensing, scheduler
timestamps and source destinations require deployment verification.

## Bring a job into your private workspace

On Jobs, choose **Add a job**. **Paste description** accepts up to 20,000
characters, an optional company and an optional original link. The pasted
text is treated as plain text and control characters are stripped while line
breaks and tabs are preserved. Saving a pasted link does not fetch the page.
Use the existing analysis control to review detected skills and requirements
before saving.

**From a link** accepts public HTTPS URLs. It checks the site's robots.txt for
ResumePilotBot, checks DNS addresses and redirects, and reads only JobPosting
JSON-LD. It follows at most three same-origin redirects per request and uses
a 1 MiB response cap. The posting must contain one readable JobPosting.
Public ATS links follow the same policy. The limit is 10 attempts per account
and 40 per IP per 24-hour window. The input URL is sent in the request body.

Imports return a draft with the posting title, company, location, derived
skills, original link and an excerpt of up to 600 characters. Review it before
saving. Imported jobs belong to their owner and never enter the live catalog.
LinkedIn, Naukri, Indeed, Glassdoor, AmbitionBox and their blocked aliases use
the link-only or paste flows. Link-only saves do not fetch the posting.

Two additive migrations add the original URL and import marker to private
job descriptions. No configuration is required. The existing PUBLIC_SITE_URL
supplies the bot's contact origin when configured.

## Grounded AI guidance

Configure Gemini with AI_PROVIDER and GEMINI_API_KEY. The health endpoint
reports whether Gemini is configured. AI_TIMEOUT_MS bounds a request and
its transport retry. Synchronous Gemini generation retries one HTTP
429 or 5xx response after 500 ms. Existing per-minute limits and plan
allowances apply alongside the 60-request per-account, 24-hour limit.
The production startup guard rejects the fake provider. Test mode is
available with a disposable local or CI environment.

Interview requests carry the job title, company, skill requirements, a
bounded stored excerpt and reviewed resume facts. Contact filtering runs
before clipping the text. The model writes questions and tips from a limited
vocabulary and references structured job and resume facts. The server inserts
the checked labels and drops invalid questions. The interview displays the
job and resume evidence beside the question.

Career Assistant counts distinct private, non-practice saved descriptions
that list each missing skill. Career plan requests carry only the selected
skill or evidence topic names. The app calculates counts and listing links
and attaches supported official documentation from the maintained
learning-resources configuration. Plans are guidance. Current counts
describe the user's saved jobs.

Best-match ordering in Live Jobs and live recommendations scores at most the
newest 2,000 listings after visibility and search filters are applied. Posting
date orders that window, with undated listings last and listing ID breaking
ties. Narrow the filters to include older listings in the ranking window.

## Provider health and listing freshness

Each enabled source shows its own last completed attempt and successful sync.
**Never synced** means there is no recorded attempt. **Current** means the last
attempt completed successfully within the freshness window. **Delayed** means
the last successful run is older than that window. **Unavailable** means the
most recent attempt failed or was incomplete. Skipped runs do not advance
either timestamp. Source health describes the feed. An individual posting can
still have a recent check during an incomplete run if the provider returned it.

Set `JOB_LISTING_FRESHNESS_HOURS` on the API and alert worker together. The
default is 48 hours, and accepted values are whole hours from 1 through 720.
Live Jobs and Recommendations keep open provider listings visible with their
own check time. A stale or unchecked provider listing has no primary Apply on
Source action and cannot produce or surface a saved-search or deadline alert.
A fresh alternate keeps its own source label and check time. Campus listings
use the coordinator-provided application URL and the existing publication,
closing date, and membership rules. A campus posting without a URL tells the
candidate to contact the placement cell. Saved reports and application
history remain available. An incomplete or failed run does not close omitted
rows. Explicit closure, expiry, and the complete-sync missing-listing policy
continue to apply.

### First authorized staging sync with Greenhouse

1. Obtain written approval for one named employer and board token. Record
   permission to retrieve, store and display the agreed fields, attribution,
   link to the original posting, polling cadence, retention and withdrawal
   process. Record the approver, scope, reference and review date in Platform
   operations using `company_permission`. Public GET access does not establish
   republication permission. The existing adapter uses the Job Board API's
   listing GET and `absolute_url`. It submits no applications. [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html)
2. Obtain explicit authorization to use the dedicated staging environment
   and to make the first live request. Verify the staging deployment runs
   PR 41 or later, uses its staging database, preserves the production
   fixture/provider restrictions and has indexing disabled. Register the
   approved Greenhouse board slug. Leave every other board disabled and keep
   Adzuna and career-page sync off.
3. After authorization, enable the approved registry entry and set
   `ENABLE_COMPANY_BOARD_SYNC=true` for staging only. Keep the scheduled
   service paused for the initial check. Use Platform operations → Job
   sources → Run now for that source. Record the deployment SHA, source key,
   outcome, checked/opened/updated counts and timestamp. If a run is partial
   or fails, inspect the safe error code before attempting another run.
4. As a staging candidate, verify the correct company/Greenhouse label,
   per-source status, listing check time and original application URL in Live
   Jobs and Recommendations. Verify a repeat run does not duplicate the
   listing or its alerts. Do not submit an application. Use isolated
   fixtures for failure, staleness and closure drills so real records stay
   intact. Enable the approved staging schedule only after review, or
   disable the board and source flag to end the pilot.

PR 41 uses a mock Greenhouse transport and disposable local PostgreSQL.
No board permission, hosted configuration, live response or activation
has been verified.
