# Live Jobs

Open **Placement Cell**, choose **Manage** for your cell, and create a campus listing. Enter the original job details and any available company, location, work mode, employment type, application URL, or dates. Leave unknown fields blank. Zero years means entry-level, while a blank experience field means unspecified.

Publish the listing to expose it to active student members. Candidates can open **Browse live jobs** from Jobs, use **Apply on source** when an application URL is supplied, or open Compare. Closing dates are inclusive UTC dates. Expired listings disappear from discovery and cannot be used for a new comparison or application; the next coordinator catalog read records them as closed. Use **Close** to stop discovery early or **Archive** to retire a listing. Saved comparisons and application records preserve their historical data.

## External feeds

Campus publishing is the active production source. External activation requires a named provider, approved feed credentials, permission to display its listings and application URLs, plus an adapter for that provider's pagination and rate limits. No external provider or sync schedule is enabled in production.

The server-side sync accepts a `JobSourceAdapter` and a cursor, and upserts by provider and external ID. Identical URLs in different listings can lead to distinct jobs; the sync keeps those listings separate. Each run records its outcome, checked count and safe error codes. Successful rows retain their original URL, dates and last checked time. Explicitly closed or expired listings leave discovery. Omitting a row during a partial or failed check leaves its data unchanged, apart from normal expiration. A PostgreSQL advisory lock prevents simultaneous runs for the same source. Checks have a two-second per-request deadline, a 15-second page-fetch budget, a bounded page count and short retries for timeouts and transient failures.

To test the feed locally, use a disposable database and run:

```sh
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api build
JOB_SOURCE_FIXTURES=true pnpm --filter @resumepilot/api jobs:sync-fixture /path/to/feed.json
```

The fixture runner rejects production mode. A minimal one-page fixture contains:

```json
[{"complete":true,"errors":[],"listings":[{"externalId":"demo-1","status":"open","listing":{"title":"SQL trainee","description":"Synthetic example","requiredSkills":["SQL"],"applicationUrl":"https://jobs.example.test/sql"}}]}]
```

Use `"status":"closed"` with the same external ID to exercise closure. Closure records may omit the listing fields to keep its last known details. Multi-page fixtures use zero-based string indices in `nextCursor`. Once provider access is approved and the adapter is verified, schedule that adapter as a separate deployment job and monitor the recorded outcomes.

## Search and live recommendations

Live Jobs searches title, company, and required or preferred skills by case-insensitive substring. Location, work mode, and employment type match whole values case-insensitively. Separate alternatives within one filter with semicolons. Categories combine with AND. Unknown fields are excluded when a corresponding concrete value is selected. The experience filter distinguishes zero years, positive minimums, and unspecified. Posting date is an inclusive UTC lower bound. Discovery uses stable listing-ID pagination and keeps open listings with insufficient scoring requirements visible.

Save target roles and preferred locations, work modes, and employment types in Career profile. Live recommendations copy those values into editable filters. Roles match title substrings. Changing a search edits only its URL. Choose an owned reviewed resume to rank eligible live listings using the current saved profile and existing deterministic scorer. Results sort by unrounded score descending, then newest posting date with undated listings last, then stable listing ID. Pagination happens after ranking. Zero scores remain eligible. Listings without scorable requirements have a separate empty state. The explanations show evidence gaps and any matches with saved preferences, even when the current filters have been broadened.

Compare carries forward the selected resume and live listing. Campus jobs are visible only to active student members of that listing’s cell. Imported listings are available to signed-in candidates. Practice recommendations and private job descriptions remain available in their own workflows.
