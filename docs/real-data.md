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
