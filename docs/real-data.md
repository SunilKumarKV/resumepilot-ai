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
