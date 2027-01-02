# ResumePilot AI

AI resume analysis and explainable job matching for students and freshers. ResumePilot AI helps users analyze their resumes, understand how they match a job description, and decide what to improve. This is an individual third-semester MCA project.

## Repository layout

| Path                                                         | Responsibility                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `apps/web`                                                   | Next.js App Router frontend with React, strict TypeScript, and Tailwind CSS |
| `apps/api`                                                   | NestJS REST API with strict TypeScript, organized into application modules  |
| `apps/api/prisma`                                            | PostgreSQL schema and versioned Prisma migrations                           |
| `compose.yaml`                                               | Local PostgreSQL service and persistent development volume                  |
| `.github/workflows/ci.yml`                                   | Pull request and main-branch verification, including Playwright             |
| `render.yaml`, `apps/api/Dockerfile`, `apps/web/vercel.json` | Proposed staging service configuration                                      |
| `pnpm-workspace.yaml`, `pnpm-lock.yaml`                      | Workspace configuration and the root dependency lockfile                    |

## Prerequisites

- Node.js 24 LTS (24.7 or later for native Argon2id). With nvm installed, run `nvm install && nvm use` in the checkout.
- pnpm 11.0.3. Install it with `npm install --global pnpm@11.0.3`.
- Docker with the Compose plugin and a running Docker daemon.

## Clean local setup

Run these commands from the repository root.

```sh
cp .env.example .env
pnpm install --frozen-lockfile
docker compose up -d --wait
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api db:seed
pnpm dev
```

Open the [web app](http://localhost:3000). The API listens on port 4000 by default. On hosted services it uses `PORT` when `API_PORT` is unset. To start one app on its own, run `pnpm --filter @resumepilot/web dev` or `pnpm --filter @resumepilot/api dev`.

Use `pnpm --filter @resumepilot/api db:migrate --name add_feature` after changing the Prisma schema during development, replacing `add_feature` with a descriptive migration name. Commit the generated migration. Use `db:deploy` to apply committed migrations in a fresh checkout or in CI.

Use `docker compose stop` to stop PostgreSQL while keeping local data. To use a different database host port, update both `POSTGRES_PORT` and the port in `DATABASE_URL` in the root `.env`.

### Environment files

| Consumer                    | Source                                                                                                                                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker Compose              | Root `.env` supplies `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, and optional `POSTGRES_PORT` (default 5432).                                                                                                        |
| API runtime and smoke tests | Root `.env` or exported variables. The runtime validates `DATABASE_URL`, `API_PORT` (default 4000), and `WEB_ORIGIN` (default `http://localhost:3000`) at startup.                                                            |
| Prisma CLI                  | Root `.env` or exported `DATABASE_URL` through the API's Prisma config.                                                                                                                                                       |
| Web                         | Set optional server-only `API_INTERNAL_ORIGIN` in `apps/web/.env.local` or the web process environment. It defaults to `http://127.0.0.1:4000`. Set it before building and running Next.js when using a different API origin. |

Exported environment variables take precedence over dotenv defaults. The database URL and credentials belong in the API and Compose configuration.

### Candidate signup

1. Open [Create your account](http://localhost:3000/register). Enter a display name, email, and password of at least 12 characters.
2. Sign in from [the login page](http://localhost:3000/login).
3. Set your target job roles and experience level on [Career profile](http://localhost:3000/profile), then save. Sign out and sign back in to see your saved preferences.

Browsers call the Next.js origin at `/api/auth/*`, `/api/profile`, `/api/resumes` (including analysis), `/api/jobs`, `/api/job-catalog`, `/api/compare`, `/api/compare-versions`, `/api/interview-practice`, `/api/recommendations`, `/api/saved-analyses`, and `/api/applications`. Next.js forwards those routes to the NestJS API. Set `WEB_ORIGIN` to the exact browser-facing scheme, hostname, and port, without a trailing slash. Use `localhost` for the defaults. For production, set `NODE_ENV=production`, use an HTTPS `WEB_ORIGIN`, and keep NestJS behind Next.js on the private network. The session cookie is HttpOnly and SameSite=Lax. Production adds Secure, and sessions expire after seven days.

Registration and login allow five requests per normalized email and action per minute, with a shared limit of 60 requests per minute per API process. The limits apply to a single API instance. An installation with multiple API instances needs a shared limiter.

### Resume uploads

Sign in and open [Resumes](http://localhost:3000/resumes) to upload one unencrypted, text-based **PDF or DOCX** at a time. The server checks the file extension and document structure, with a **5 MiB** upload limit for either format. Older `.doc` files and macro-enabled Word documents need to be saved as standard `.docx` first. Image-only scans need selectable or editable text.

PDF extraction is limited to 30 pages, 250,000 characters and 20 seconds. DOCX extraction runs locally in a bounded worker using Mammoth, with a 20-second limit, at most 256 ZIP entries, 8 MiB per expanded entry, 24 MiB total expanded data and 250,000 extracted characters. It reads the main Word document in source order. Paragraphs and list items appear as separate text blocks. Tables are read row by row, in cell order. Visual layout, bullet glyphs, headers and footers, and embedded images are outside the text preview. The parser does not retrieve linked resources.

Both formats use the same private preview and structured analysis. The preview shows the first detectable email address and phone number for review. The analysis redaction flow removes detectable contact fields before sending text to the configured provider. DOCX uses shared text readability checks, with PDF layout checks unavailable.

Each upload gets its own ID. PostgreSQL retains the candidate association, display filename, format, file size, creation time and extracted plain text. The API parses the original in memory and releases it after extraction. The library is private to the signed-in candidate, and deleting a resume removes its saved text and metadata.

Use **Archive** in a resume's actions menu to move it out of the active
library. Enable **Show archived resumes** to preview, restore, or permanently
delete it. Saved comparisons, application links, and resume text remain
available while the resume is archived.

### Private job description intake

In Jobs, choose **Paste Text** or **Upload Document**. The same local PDF and DOCX extraction limits apply, and the editable job text preview is limited to 20,000 characters. Extraction does not save a job or contact an AI provider.

Select **Analyze Job Description** and confirm the transfer to draft requirements from the preview text. The review displays source excerpts and preserves experience ranges and alternatives. A numerical minimum is suggested only for an explicit supported requirement. Blank means unspecified and zero means explicitly no experience required. The existing scorer still uses reviewed skills and the minimum experience field. Education, responsibilities, industry and keywords are saved as review notes.

Edit the draft, select **Save job description**, then use **Compare this job**. Paste, document preview, editing and saving work with `AI_PROVIDER=disabled`. Use labeled synthetic lines such as `Title:` and `Required skills:` with the deterministic fake provider.

### Resume sharing and upload privacy

Share a saved version from the resume editor with an expiring, revocable link. See [sharing and data lifecycle](docs/resume-sharing-privacy.md) for scanner setup, AI disclosures and deployment checks.

### Resume builder and exports

Start a blank resume, import a reviewed PDF or DOCX profile, or duplicate an existing resume in the builder. Drafts autosave and saved versions retain their content and formatting. See [Resume builder and exports](docs/resume-builder.md) for version restoration, templates, and PDF and DOCX downloads.

### Resume Quality and match evidence

Resume Details includes a separate content rubric and optional editorial feedback. Private job comparisons display reviewed education and keyword evidence without changing the numeric match score. See [Resume Quality and matching policy](docs/resume-quality-matching.md) for the rubric, supported alternatives and a worked example.

### Resume readability checks

See [ATS Readiness rubric and worked example](docs/ats-readiness.md) for points, coverage, and comparing two uploads.

Open a saved resume preview and look for **Readability Checks**. The checks run on stored text for every upload. They use neither Gemini nor the match scorer. Each result reflects what ResumePilot's parser detected. The panel cannot determine visual layout, section completeness, or how another ATS will read the PDF.

- Standalone headings are matched case-insensitively, with collapsed whitespace and an optional trailing colon. Accepted headings are **Education**, **Academic Background**, **Academic Qualifications**; **Skills**, **Technical Skills**, **Core Skills**; **Projects**, **Academic Projects**, **Personal Projects**; **Experience**, **Work Experience**, **Professional Experience**, **Internship**, **Internships**, and **Internship Experience**.
- Email and phone checks report presence only. Phone heuristics recognize common Indian mobile and landline formats, North American formats with separators, and international numbers prefixed with `+` or `00`. Other phone formats can be missed, and other strings with the same shape can be detected.
- Two or more Unicode replacement characters trigger **Review needed**. Use the preview to check for other extraction problems, such as missing or out-of-order text.

For the demo, upload `apps/api/test/fixtures/readability-before.pdf` and preview it. **Build Log** produces **Heading not detected** for Projects. Choose **Upload a revised PDF**, upload `readability-after.pdf` from the same directory, and preview it. The standalone **Projects** heading is detected. For your own document, use **File → Export** or **Save As PDF** in the original editor and confirm you can select the resulting text. Image-only scans need a text layer.

### Resume analysis

Open a saved resume preview and select **Analyze Resume**. Review the source excerpts and add, edit, or remove entries in each section. Corrections are stored separately from the extraction. An edited AI entry is replaced by a candidate-supplied entry, and a removed AI entry stays hidden on reruns when its section and normalized name match. Saved profiles and manual corrections remain available with generation disabled.

Configure these API-only values in the root `.env` or in the API process environment.

| Variable         | Value                                                                                                                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AI_PROVIDER`    | `disabled` by default. Use `fake` for demos and CI or `gemini` for Google Gemini. The fake provider reads labeled lines such as `Skills: TypeScript, SQL` and `Project: Campus timetable app`.           |
| `GEMINI_API_KEY` | Server-only Gemini API key. Leave it blank for fake or disabled mode. Gemini without a key leaves generation unavailable.                                                                                |
| `GEMINI_MODEL`   | Gemini model ID. Defaults to `gemini-3.5-flash-lite`.                                                                                                                                                    |
| `AI_TIMEOUT_MS`  | Per-request provider deadline in milliseconds. Defaults to `90000` and accepts `50`–`120000`. The Next.js rewrite allows 120 seconds. The default leaves time for the API to save and return the result. |

Only the explicit analysis action sends text to the selected provider. Gemini receives up to 20,000 characters of extracted text after common contact fields, email addresses, phone numbers, links, and obvious instruction lines are filtered. Other personal details may remain. The fake provider runs locally. Provider diagnostics report status and field names. The key, resume text, and raw provider responses stay out of application logs. Transient upstream server errors get one retry within the same deadline.

Schema version 1 covers skills, education, projects, internships, work experience, and certifications. Missing sections are empty arrays and missing entry details are null. On the server, each excerpt must match text in both the saved resume and the redacted text submitted to the provider. Matching applies Unicode NFC, removes discretionary soft hyphens, collapses whitespace, and preserves case and other punctuation. Names and details must also appear verbatim in the evidence after the same normalization. Unsupported entries are omitted. Candidate corrections are labeled separately and do not require an AI excerpt.

Generation allows up to three attempts per candidate and 30 total attempts per minute per API process. A PostgreSQL lease allows one active generation per resume and fences off expired attempts. Edits use version checks to prevent stale tabs from overwriting newer corrections.

### Jobs workspace and sample catalog

See the [Live Jobs guide](docs/live-job-catalog.md) for coordinator publishing, closing dates, and external feed setup status.

For local or staging practice examples, run `pnpm --filter @resumepilot/api db:deploy` and then `pnpm --filter @resumepilot/api db:seed`. The seed creates four synthetic fresher roles and refreshes changed seed data by stable ID. Rerunning an unchanged seed leaves the catalog and private jobs intact.

Sign in and open [Jobs](http://localhost:3000/jobs).

- Select **Paste a job description**. Paste the original text, enter a title, and add required and preferred skills one per line. Enter a minimum number of years only if the posting states one. Zero means an explicit entry-level requirement. A blank value means the minimum is unspecified. Save and reopen the job from **Saved job descriptions**.
- Select **Browse sample roles** and open any listing labeled **Sample listing**. Select **Make a private copy** to open an editable copy. Changes to that copy are private, and the shared sample stays available for other candidates.

Skills are trimmed and deduplicated case-insensitively. Required skills take precedence when a skill appears in both lists. Empty skill lists are supported. Requirements are entered manually and the original description is stored as plain text. Both paths work with `AI_PROVIDER=disabled`.

### Explainable resume-to-job match

Open [Compare](http://localhost:3000/compare), select a resume with a reviewed profile and a saved or sample job, and select **Compare**. The score uses the current saved profile, including candidate edits. AI generation can be disabled. The result shows matches, unevidenced requirements, and the source or candidate origin of each matched entry.

**Scoring policy 1.0.0**

| Component        | Base points                                                    |
| ---------------- | -------------------------------------------------------------- |
| Required skills  | 70 × matched required / total required                         |
| Preferred skills | 20 × matched preferred / total preferred                       |
| Experience       | 10 × min((documented relevant months / 12) / minimum years, 1) |

Normalize skill names by collapsing whitespace, trimming, and lowercasing. The v1 aliases are `JS → JavaScript`, `TS → TypeScript`, `NodeJS` or `Node JS → Node.js`, and `Postgres → PostgreSQL`. Compare normalized names directly. Java remains distinct from JavaScript. Each skill counts once, and required skills take precedence over preferred duplicates.

For experience, use a work or internship entry that names the job title or a listed skill (including its aliases) as a complete phrase in its name or details. The same entry must show a single unambiguous, closed month range such as `2023-01 to 2023-06` or `Jan 2023 – Jun 2023`. The matcher counts both endpoint months and combines overlaps across entries. Open-ended, year-only, and undated duration claims do not contribute. With no qualifying dates, the result shows **Experience not evidenced**. Candidate-entered evidence is self-reported and labeled in the result.

Exclude empty skill lists and experience with a zero or unspecified minimum. Divide earned base points by the sum of applicable base weights, then multiply by 100. Round the final displayed score to the nearest whole percent. When no components apply, the result shows **Insufficient job requirements**.

For a hand check, use a resume with JavaScript, Git, SQL, and React. Compare it to a job requiring JavaScript, Git, SQL, and Testing, preferring React and Docker, with the experience minimum left blank. The calculation is **(52.5 + 10) / 90 × 100**, displayed as **69%**.

### Job recommendations and skill gaps

Run the catalog seed, then open [Recommendations](http://localhost:3000/recommendations) and select a resume with a saved analysis or candidate-entered profile. For the demo, use a synthetic resume with **JS and React** as its only skills. **Junior Developer** ranks first at **50%**. The highest-priority gap is Git. Open that recommendation to see the same resume and sample job preselected in Compare, with the same score and the full gap explanation.

Rankings use scoring policy 1.0.0 and the candidate’s current saved profile. They sort by unrounded score descending, with ascending catalog ID for exact ties. A job with any scoring component remains eligible at zero points. Jobs with no applicable components are omitted.

The recommendation cards show up to three matches and three gaps. Gaps are ordered by required skills, minimum experience, then preferred skills. Compare shows the full list for sample and private jobs. A gap describes missing or insufficient resume evidence. Suggestions focus on documenting completed work or building new practice. This workflow works with `AI_PROVIDER=disabled`.

### Dashboard and saved comparison history

On [Compare](http://localhost:3000/compare), select a resume and job, then choose **Save Analysis**. Open the saved report from the confirmation link or from [Dashboard](http://localhost:3000/dashboard). To demo history, save a comparison, edit a scored skill in the resume profile, and reopen the report. **Run Again** opens an updated comparison. Save it to create a separate report.

A save captures the score, scoring policy version, job requirements, profile revision and score inputs, supporting excerpts, and prioritized gaps. The API rebuilds the comparison from the current server records. If either record changed since Compare ran, review the updated result before saving. A retry of the same save request returns the existing report.

Reports are private and retain their original result after edits to the resume profile, the source job, the catalog, or the scoring policy. A deleted job leaves its saved requirements available. Deleting a resume cascades to its reports in the same database transaction. Candidates can also delete a report directly. Reports store the excerpts used as evidence alongside the scoring inputs.

### Fresher Project Coach demo

Open the synthetic resume preview, analyze it with `AI_PROVIDER=fake`, and choose **Coach Campus timetable app** in Projects. The coach prefills the project title and shows saved context for review. You can also start from a blank form.

For a synthetic MCA project, enter a problem such as missed classroom changes, tools like TypeScript and SQLite, your work on the room-change filter, and a qualitative result you can verify. Enter a measured result only if you have one. For a team project, describe the team's work separately from your own. Confirm the facts, generate bullets, review each draft beside its facts, and edit, copy, or save a bullet. Refresh and reopen the preview to see the candidate-approved wording.

The fake provider works locally. If Gemini is configured, Generate Bullets sends only the confirmed drafting fields. The provider selects bullet structures and references, and the API renders wording from the supplied facts. Drafting and extraction share the existing provider timeout and rate limit. Saving writes a candidate correction and preserves the extraction and historical reports.

### Compare resume versions

From **Compare**, choose **Compare Versions**. Select two separately uploaded resumes with a saved structured profile, then choose one private or sample job. Selectors show the upload date and time. The comparison uses each upload's current effective profile. Saved reports are historical snapshots, and the app does not keep independently selectable versions of edits within a single upload.

Both resumes use one job snapshot and the same scoring policy. Experience is based on closed month ranges, so it has no moving reference date. The change in percentage points uses the two displayed scores. The results distinguish changes in matched requirements from wording or source changes that leave coverage unchanged.

For the demo, add JS and React to **Before** and JavaScript, React, and Git to **After**. Compare both against **Junior Developer**. The score rises from **50% to 89% (+39 percentage points)** as Git becomes evidenced. JS and JavaScript match the same requirement. Save Before with the existing Compare workflow to verify the original report stays at **50%**.

### Interview Practice

With `AI_PROVIDER=fake` and the sample catalog seeded, upload `apps/api/test/fixtures/resume-text.pdf` and analyze it. On **Compare**, select that resume and **Junior Developer**, then choose **Start Interview Practice**. The selections carry over. Choose **Campus timetable app**, select **Generate Questions**, and reveal the suggested points for the first question. Use **Next** and **Previous** to move through the five questions. Leaving projects unchecked gives role-based practice. The resume analysis link lets you add a project if your profile has none.

Practice sets live in the current page and are cleared when you change selections or leave. The API uses the existing AI provider, timeout, and shared generation rate limits. With Gemini selected, clicking **Generate Questions** sends the job title, structured skill and minimum-experience requirements, and sanitized names and details for up to two selected projects. The API filters contact-like content and omits raw resumes, evidence excerpts, unselected projects, and job descriptions. The provider chooses question templates and references. The API verifies those references and renders answer prompts that ask for the candidate's own examples.

### Saved mock interviews and answer feedback

From **Interview Practice**, select a reviewed resume, a job, and **Technical**,
**HR**, **Behavioral**, or **Mixed**. Select **Start mock interview**. Save a
written answer or skip to unlock its suggested points. Refresh to resume at
the first unanswered question, or open a session from **Saved mock interviews**.
Submitted answers are final for that session. Use **Delete interview** to remove
its questions, answers, and feedback. Deleting the source resume or account
also removes the session.

After all five questions are answered or skipped, select **Evaluate answers**.
With Gemini configured, this explicitly sends the answered questions, written
answers, question topics and categories, and the job title. The API filters
recognizable contact details and omits raw resumes, project details, and full
job descriptions. Leave out confidential information. A failed evaluation
leaves saved answers available, and a retry after completion returns the
original feedback. With `AI_PROVIDER=fake`, both generation and feedback
run locally using synthetic ratings.

Rubric **1.0** rates each answer from 0 to 2 for relevance (addresses the
prompt), clarity (organizes the explanation), and supporting evidence (gives
an example, own action, or check). Technical questions add accuracy
(correctness of the explanation). A 0 means missing or incorrect, 1 means
partial, and 2 means strong. The score is earned points divided by assessable
points, rounded to the nearest whole percent. Skipped and unassessable answers
are shown separately and receive no weight. For example, 6 of 8 points on one
technical answer and 4 of 6 on one behavioral answer gives **71%**, with two
answers assessed and three skipped. With no assessed answers there is no
numeric score. This is feedback on one practice session.

Each review quotes an excerpt verified against the text sent for evaluation.
Behavioral feedback uses Situation, Task, Action, and Result to suggest
follow-ups. The practice plan uses low technical ratings and other rubric
gaps to suggest tasks for the next practice session.

Apply the schema with `pnpm --filter @resumepilot/api db:deploy`.

### Application tracker and saved PDF reports

Open a private job in **Jobs** or choose **Browse sample roles → Junior Developer**, then select **Track application**. You can also track the selected job from **Compare**. Open **Applications**, choose a resume version if you used one, and move the entry through **To Apply**, **Applied**, **Interview**, or **Closed**. Use the stage filter to narrow the list. Sample jobs carry a demo label. The tracker retains the original job title and company after the listing is edited or deleted. Deleting a linked resume clears the reference and shows **Resume unavailable**.

To demo a report, compare a reviewed synthetic resume with **Junior Developer**, choose **Save Analysis**, open the saved report from **Dashboard**, and select **Download PDF**. The PDF contains the saved job requirements, match score or insufficient-requirements status, scoring version, report date, component breakdown, supporting excerpts, and prioritized gaps. Source edits do not change the download. The export omits the original PDF and raw resume, and filters recognizable contact values from the exported text. Review the saved excerpts before sharing the file. The embedded fonts cover Latin, Greek, Cyrillic, and Devanagari text.

Apply the tracker migration to an existing database with `pnpm --filter @resumepilot/api db:deploy`. Use `pnpm --filter @resumepilot/api db:seed` if the sample catalog is missing.

### Placement-cell pilot

Apply the migration and register an ordinary account for the coordinator before provisioning the cell. Run the admin command from the repository root using the intended environment's database connection.

```bash
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api placement:provision mca-pilot "MCA Placement Cell" coordinator@example.test
```

The command is safe to rerun for the same cell and coordinator. Memberships are scoped to the cell. The command requires an existing account and leaves existing student memberships in place.

1. Sign in as the coordinator, open **Placement Cell**, and choose **Manage MCA Placement Cell**. Create a listing with requirements, save the draft, and publish it.
2. Create an invitation for a synthetic student's email. Copy the link immediately and send it privately yourself. Links expire after 48 hours and can be revoked while unused. The link token is kept in the URL fragment and submitted only when the candidate chooses **Join placement cell**. The database stores its digest.
3. In a separate browser profile, sign in as the invited student and open the link. Open a published campus listing, choose **Compare**, select a reviewed synthetic resume, and save the result. Archive a listing to remove it from the catalog and disable fresh comparisons. Saved owner reports remain available.
4. Open the saved report, choose **Share with Placement Cell**, review the preview, and select the named destination. Return to the coordinator workspace and open the report from **Reports shared with this cell**. Revoke the grant from the saved report and reload the coordinator view to verify access ends.

Coordinators see the job title, report date, saved score and scoring version, numeric component breakdown, and prioritized gaps. The preview shows the same fields. The coordinator view omits the student's identity, resume name and contents, supporting excerpts, and PDF. Candidate-controlled revocation, report deletion, and membership removal end server access. Coordinators can remove student memberships from their own cell. Run the local browser smoke with `pnpm test:e2e e2e/placement-pilot.spec.mjs` after building with the local test database available.

### Production website and dashboard

Set `PUBLIC_SITE_URL` to the production HTTPS origin and `WEB_INDEXABLE=true` in the **web build** environment when the public site is ready to index. Leave `WEB_INDEXABLE` unset on staging. Vercel preview deployments stay non-indexable even if the flag is set. The production sitemap includes the homepage and the synthetic sample comparison. Both publish page-specific metadata and JSON-LD. The workspace and account routes retain noindex headers and metadata. The shared social preview uses product branding and an illustrative report with no candidate data. The web app also needs `API_INTERNAL_ORIGIN` and the API needs the matching `WEB_ORIGIN`.

Run `pnpm --filter @resumepilot/api db:deploy` for every deployment. Local and staging operators can explicitly run `pnpm --filter @resumepilot/api db:seed` to enable practice examples. Release commands apply migrations only. Published campus jobs require an authorized coordinator and active student membership.

The Dashboard counts the signed-in user's uploaded resumes, saved comparisons, live applications, and practice applications separately. Saved comparisons include both types and carry a source label. Direct catalog reports and applications use their existing source markers. New private copies inherit a practice marker, so comparisons and applications created from them remain practice records after edits. Older private copies were saved without provenance and retain their existing classification. The migration preserves report snapshots.

### Health checks

| Local endpoint                              | Expected response                                                                                                                             |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [GET /health](http://localhost:4000/health) | HTTP 200 with `{"status":"ok"}` while the API is running                                                                                      |
| [GET /ready](http://localhost:4000/ready)   | HTTP 200 with `{"status":"ready"}` when the migrated database responds. HTTP 503 with `{"status":"unavailable"}` if the database check fails. |

To verify the failure path with the API still running, stop PostgreSQL with `docker compose stop postgres` and run `curl -i http://localhost:4000/ready`. Restart PostgreSQL with `docker compose up -d --wait` and repeat the request to verify recovery.

## Staging

The proposed stack uses a Vercel Next.js project, a Render Docker web service, and a dedicated Render PostgreSQL 16 database. The checked-in blueprint uses paid Render plans to run the database release step separately from startup. Apply it only in an authorized staging workspace.

1. Create the Vercel project from this repository with **Root Directory** set to `apps/web`, **Include source files outside of the Root Directory** enabled, framework **Next.js**, and **Node.js Version** set to `24.x`. Enable Corepack with `ENABLE_EXPERIMENTAL_COREPACK=1` and expose Vercel system environment variables. The project uses the root workspace lockfile and the pinned pnpm version.
2. Reserve a stable HTTPS hostname for the staging web project. In an authorized Render workspace, apply `render.yaml` from the intended staging revision and enter that hostname as the exact `WEB_ORIGIN`, without a trailing slash. The database connection is injected through Render's internal database reference. Leave Render's `PORT` available and leave `API_PORT` unset for the platform to choose the port.
3. Set Vercel's server-side `API_INTERNAL_ORIGIN` to the Render service's HTTPS origin in the selected staging environment, then deploy the same revision to the stable web hostname. Set it for build and runtime. The Next.js external rewrites forward requests directly to Render, including cookies, Origin, and multipart requests. Keep uploads on the external rewrite. The signed-IP proxy only matches bounded requests below 4 MB and leaves larger uploads on the original path.

| Service      | Variables                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render API   | `DATABASE_URL` via the staging DB reference, stable HTTPS `WEB_ORIGIN` and `PUBLIC_SITE_URL`, server-only `INTERNAL_PROXY_SECRET`, approved `AI_PROVIDER=gemini` and `GEMINI_API_KEY`, and the platform's `PORT`. See the [release runbook](docs/release-operations.md#production-configuration-checks) for the remaining startup settings. |
| Vercel web   | `API_INTERNAL_ORIGIN` set to the HTTPS API origin, matching server-only `INTERNAL_PROXY_SECRET`, `ENABLE_EXPERIMENTAL_COREPACK=1` for the pinned package manager, and `WEB_INDEXABLE=false` for staging.                                                                                                                                    |
| Smoke runner | `E2E_BASE_URL` set to the staging web origin. Optional `E2E_API_BASE_URL` checks the API directly as well as through the web proxy.                                                                                                                                                                                                         |

Keep credentials in the hosting providers' secret settings. The staging web app needs no database credentials or Gemini key. The Render pre-deploy command applies migrations from the image. Practice
fixtures belong in disposable local and CI databases.

After deploying, verify both the direct API and web proxy. Use the actual origins in place of the placeholders.

```sh
curl --fail --silent --show-error "https://YOUR-API-ORIGIN/health"
curl --fail --silent --show-error "https://YOUR-API-ORIGIN/ready"
E2E_BASE_URL=https://YOUR-WEB-ORIGIN E2E_API_BASE_URL=https://YOUR-API-ORIGIN pnpm test:e2e
```

The disposable local and CI smoke tests cover the deterministic fake
provider, resume parsing, editing, scoring, recommendations, history,
cookies, Origin validation, a 5 MiB multipart upload and account isolation.
For hosted provider verification, use approved synthetic accounts and
follow the [isolated staging checklist](docs/pr-44-invited-beta-release.md#hosted-launch-gates).

### MCA demo

1. Sign up and sign in with a synthetic account. Upload the synthetic fixture at `apps/api/test/fixtures/resume-text.pdf`.
2. Preview it and select **Analyze Resume**. Review the project excerpt, then add JavaScript and React to the demo profile.
3. In **Compare**, select the sample **Junior Developer** job. Inspect the **50%** score and the Git evidence gap. Open the same match through **Recommendations** to see the same score.
4. Save the analysis and open it from **Dashboard**. Change the synthetic profile's React entry to Git. **Run Again** shows **78%** and the saved report still shows **50%**.
5. Sign out and reopen the saved report URL to demonstrate the sign-in requirement.

### Web visual checks and component library

Use the same disposable PostgreSQL database, migrations, and builds as the browser suite below. Playwright starts the locally built web and API servers and creates synthetic accounts for the dashboard snapshots.

```sh
pnpm exec playwright install chromium
pnpm --filter @resumepilot/web test:visual
pnpm --filter @resumepilot/web storybook
pnpm --filter @resumepilot/web build:storybook
```

The visual suite covers the landing page, sign-in, sample comparison, and first-run dashboard in desktop light, desktop dark, and 390 px mobile light. It fixes the viewport, locale, timezone, browser version, and reduced-motion preference. The checked-in baselines cover macOS 15 and CI’s Ubuntu 24.04 runner with the workspace-pinned Chromium. To adopt a different platform, generate and review its baselines before enabling comparisons there. Baselines are organized by platform in `apps/web/visual/baselines/`. After a deliberate UI change, run `pnpm --filter @resumepilot/web test:visual --update-snapshots` in the matching Chromium environment and review the changed images before committing them.

Storybook runs on port 6006. Use the toolbar to switch themes and the Accessibility panel to inspect a story. The static build writes to `apps/web/storybook-static/`. Stories use the live UI components and synthetic examples.

For a comparable mobile Lighthouse run, set `PUBLIC_SITE_URL` and `WEB_INDEXABLE=true` in a local production build, then audit `/` against the production server with the same Chromium version and default mobile throttling. The sample comparison should appear in the production sitemap. Private routes should still return `X-Robots-Tag: noindex, nofollow`. See [mobile Lighthouse results](docs/lighthouse.md).

### Verification

With PostgreSQL running and the committed migrations applied, run the same checks as CI.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

To run the Chromium suite locally, start PostgreSQL and point `DATABASE_URL` at a dedicated test database. Apply the migrations and seed as above. `pnpm test:e2e` builds both apps for the test API origin with sample content enabled, then starts the web app on port 33009 and the API on port 44009. CI uses a fresh PostgreSQL service and installs Chromium with its system dependencies.

The E2E command prepares the local build needed by the accessibility and visual suites:

```sh
pnpm exec playwright install chromium
pnpm test:e2e
pnpm --filter @resumepilot/web test:a11y
pnpm --filter @resumepilot/web test:visual
```

The API tests cover liveness, readiness, account creation and authentication, session expiry and revocation, profile ownership, input validation, and Origin checks. Resume tests use synthetic PDFs and cover extraction, upload limits, ownership, and deletion.

## Roadmap

PR 01 provides the monorepo foundation. PR 02 implements candidate accounts and career profiles. PR 03 implements private PDF ingestion and text preview. PR 04 implements structured extraction and candidate review. PR 05 adds job descriptions and the sample catalog. PR 06 adds explainable matching. PR 07 adds recommendations and skill-gap analysis. PR 08 adds the dashboard and comparison history. PR 09 adds staging configuration and browser verification. PR 10 adds the Fresher Project Coach. PR 11 adds before-and-after comparison. PR 12 adds parser-based resume readability checks. PR 13 adds personalized interview practice. PR 14 adds private application tracking and PDF export. PR 15 adds the placement-cell pilot with campus jobs and student-controlled sharing.

| Feature                                                  | Status                          |
| -------------------------------------------------------- | ------------------------------- |
| 01. Student registration and sign-in                     | Implemented in PR 02            |
| 02. Student profiles and target roles                    | Implemented in PR 02            |
| 03. PDF resume upload and private library                | Implemented in PR 03            |
| 04. Resume text extraction                               | Implemented in PR 03            |
| 05. Structured resume analysis                           | Implemented in PR 04            |
| 06. Job description entry and sample catalog             | Implemented in PR 05            |
| 07. Job requirement extraction                           | Planned                         |
| 08. Resume and job skill normalization                   | Planned                         |
| 09. Resume-to-job match scoring                          | Implemented in PR 06            |
| 10. Match score explanations                             | Implemented in PR 06            |
| 11. Missing skill and keyword analysis                   | Implemented in PR 07            |
| 12. AI-assisted resume improvement recommendations       | Planned                         |
| 13. Bullet point rewrite suggestions                     | Planned                         |
| 14. Saved analysis history and resume version comparison | Implemented in PR 08 and PR 11. |
| 15. Placement opportunity tracking                       | Implemented in PR 15            |
| 16. Application status tracking                          | Implemented in PR 14            |
| 17. Placement progress dashboard                         | Planned                         |

### Compare live jobs and tailor a resume

Open **Compare alongside other jobs** from Live Jobs or Live Recommendations.
Choose two or three open listings and one reviewed resume. Each card shows
the existing Job Match Score, required-skill coverage, gaps and any published
closing date. If a job closes or becomes inaccessible, replace the indicated
selection. **Choose** opens resume ranking for that job. Select two to twenty
reviewed versions and rank them. The order uses the unrounded Job Match Score,
with equal underlying scores marked as ties. ATS Readiness is displayed
separately. Both comparison flows use the same closed-range experience policy
as Compare, which does not depend on the current date.

Choose a version and approve the data transfer to generate a draft. The AI
receives the job title, required and preferred skills, minimum experience,
and up to 24 reviewed facts from matching skills, projects, internships and
work history. It receives fact identifiers and short names/details after
contact filtering. The server uses the returned fact identifiers to render
a summary and up to three bullets. It never sends the raw PDF, full extracted
text or evidence excerpts. The existing fake provider supports the local demo.

Review, edit, and accept individual suggestions, then save a draft profile
revision. The revision copies the reviewed evidence and stores approved wording
separately, so wording alone leaves the match score unchanged. The source
upload, readiness diagnostic and earlier reports remain available. Deleting the
source resume also removes its tailored drafts and their associated reports.

### Interview schedules and application outcomes

Open **Interview and outcome** on an Applications card. Enter the interview’s
local date and time, its IANA timezone, and optional private notes. You can
reschedule or cancel it. The form asks for a different time if daylight saving
makes the time ambiguous or nonexistent. Record Offer Received, Rejected, or
Withdrawn when the outcome is known. The summary counts confirmed outcomes
and excludes practice records. Application history records stage, outcome,
resume selection and interview changes from this release onward. Opening
**Apply on source** leaves the stage unchanged. Select **Mark as Applied**
after submitting your application. The tracker retains the selected resume
reference and job snapshot when the listing closes.

### Saved Live Jobs searches and in-app alerts

On **Placement Cell → Live Jobs**, run a search, then enter a name and select
**Save current search**. Each saved search can be reopened, renamed, updated
with the currently applied filters, or deleted. Results always use current
listing data and placement-cell membership.

Digest frequency starts at Off. Choose Daily or Weekly and an IANA timezone such
as `Asia/Kolkata`. The first check is at 09:00 local time the following day or
seven days later, respectively. The baseline is captured when alerts are
enabled or filters change. Subsequent checks identify newly matching open jobs.
Overlapping searches and worker retries produce one in-app item per candidate
and job. Turning off a search removes that search as a reason to show an alert.

Application deadline and interview reminders share a separate, unchecked option in saved-search settings.
With at least one reminder opt-in, the worker checks tracked open jobs whose
deadline is today or within the next three UTC calendar days. A job gets one
reminder per deadline date. Interviews trigger one in-app reminder within 24 hours of the scheduled time. Canceling, rescheduling, closing the application, recording an outcome, or opting out hides the stale reminder. Open **Job alerts** from Live Jobs to find eligible
matches and reminders. The inbox checks current opt-ins and job access before
showing alerts. Alert records contain listing references, with no resume text
or score evidence.

Apply migrations and build the API before running the worker:

```sh
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api build
pnpm --filter @resumepilot/api alerts:run
```

Set `DATABASE_URL` as a scheduler secret and run the same `alerts:run` command
every 15 minutes from the built monorepo. The command exits nonzero on failed
checks. The next invocation retries due work. The web and API services can run
independently of the worker. Only in-app delivery is configured.

To demo, use the synthetic campus workflow, save a search, enable a digest, and
publish another matching job. When the digest is due, run the worker, open the
alert, and select **Track Job**. In Applications choose a reviewed resume
version. **Apply on source** opens the employer's site while **Mark as Applied**
updates the stage. New campus tracker entries retain their original title and
company after closure and show current status and deadline while access lasts.
Older tracker entries preserve their snapshots because they have no reliable
listing identifier to link back to the catalog.

### Account email and settings

Forgot-password, verification, and account settings use the existing session and Origin protections. New candidates can use the core product immediately. Existing candidates can verify from their profile or Account settings. Job alerts currently deliver in-app only. Any future account alert email sender must check `emailVerifiedAt` before delivery.

| API variable                 | Purpose                                                                                                                                                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAIL_DRIVER`                | `console` for development, `disabled` when no sender is configured, or `smtp` for actual delivery. Defaults to console in development and disabled otherwise. Console is prohibited in production.                |
| `MAIL_OUTBOX_DIR`            | Optional private local directory for development messages. The console identifies the message file without printing the recipient or link. Without this setting a private temporary directory is created.         |
| `SMTP_HOST`, `SMTP_PORT`     | SMTP server. Port 587 uses mandatory STARTTLS. Port 465 uses implicit TLS.                                                                                                                                        |
| `SMTP_FROM`                  | Sender email approved by the SMTP provider.                                                                                                                                                                       |
| `SMTP_USER`, `SMTP_PASSWORD` | Optional paired SMTP credentials. Supply these through deployment secrets when required.                                                                                                                          |
| `TRUSTED_PROXY_HOPS`         | Forwarding hops to trust from the right of `X-Forwarded-For`. Default 0 uses the socket IP. Set a nonzero value only behind an ingress that appends the actual client IP and prevents direct requests to the API. |

For local delivery, leave `MAIL_DRIVER` unset in development or set it to `console`. Register or request a password reset from the sign-in page. Open the message in the file printed by the API and follow its link. The files are private delivery artifacts containing working links. Delete them after use and keep the directory out of source control. Reset links expire after 30 minutes and verification links after 24 hours. Issuing a new link replaces the previous link of the same kind. The database stores only token digests.

Production replicas enforce fixed-window limits in PostgreSQL. Without trusted ingress configuration, IP limits use the socket peer. An email change takes effect only after the new address is verified. Password resets and password changes revoke all sessions. Use Account settings to export a private JSON file or permanently delete the account. PDFs are processed in memory, so there is no persisted uploaded file to remove. Deletion cascades through the saved resume records, extracted text, and the rest of the candidate's private records.

### Cover letters, resume drafts, and notifications

- **Cover letters** on `/cover-letters` uses a reviewed resume and a saved, sample, campus, or pasted job. Pick a tone and explicitly approve the transfer of selected facts and job requirements. ResumePilot uses AI to select evidence and builds the letter from the verified facts. Review, edit, and add a signature before sending. Saved letters can be copied, exported to PDF, or deleted.
- **Resume editor** is available from Resumes. It saves structured sections automatically when required fields are complete, then recalculates the draft's readiness. Use **Save as resume version** to make a draft available in Compare. The existing resume and saved comparisons retain their contents. Use **Download resume PDF** for the current saved draft.
- **Notifications** in the account menu includes new job matches, deadlines, and account activity. Mark items read individually or together. Job alert email is off by default and can be enabled under Settings after email verification. The existing `alerts:run` scheduler sends email using the configured SMTP or development mail transport. The email directs recipients to their private inbox.
- **Error monitoring** is optional. Set `ERROR_MONITOR_URL` on the API and web services to an HTTPS receiver accepting JSON. Set `NEXT_PUBLIC_ERROR_MONITORING=true` when building the web app to enable its error reporter. Events contain a service name, event name, timestamp, and API status where available. They exclude request and exception contents, session cookies, email addresses, and resume data.
- **Web unit tests** run with `pnpm test` or `pnpm --filter @resumepilot/web test`. Vitest prints coverage and writes an HTML report under `apps/web/coverage/`.

### Versioned API and background resume analysis

The API serves `/v1` routes alongside the original paths using the same NestJS
handlers. Fetch the generated contract at `/v1/openapi.json` on the API, or
`/api/v1/openapi.json` through Next.js. The contract documents cookies, Origin,
errors, and the 5 MiB PDF/DOCX upload limit. The current browser uses
database-backed opaque sessions. No current caller requires bearer JWTs or
refresh-token rotation.

Apply migrations, build the API, and start a worker in a separate terminal:

```sh
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api build
pnpm --filter @resumepilot/api analysis:worker
```

Run the web and API normally. The worker needs the same `DATABASE_URL`,
`AI_PROVIDER`, and provider configuration as the API. Use `AI_PROVIDER=fake`
on both for local demos. To use a deployment worker, run the API image with
`node dist/analysis/run-worker.js` as its command after applying migrations.
Start at least one worker before enabling the new UI in that deployment.
Playwright starts its own worker for local checks.

- `POST /v1/resumes/{id}/analysis/jobs` accepts `consent: true`, an approved
  `provider`, and a client-generated UUID `requestId`. It returns 202 and a job
  ID. Retry the same submission with the same request ID. A separate active
  request returns 409. The synchronous endpoint remains available to existing callers.
- `GET /v1/analysis-jobs/{id}` returns owner-only queued, running, succeeded, or
  failed status. `GET /v1/resumes/{id}/analysis/jobs/latest` lets the web resume
  polling after refresh. Fetch the saved analysis to read a successful result.
- The queue stores identifiers, the approved provider and fallback preference, and edit/extraction
  revisions. It does not store a copy of the resume or provider output.
  Workers claim rows atomically. Expired leases can be reclaimed after four and a half
  minutes. Transient provider or worker failures retry at most twice with
  delays of five and ten seconds. A newer edit or extraction fences the write.
- For a stalled job, verify the worker is running against the API database
  and version. Inspect job state, attempt count, lease expiry and failure
  code. For provider errors, verify matching provider names, credentials and
  timeout settings. Avoid logging upload contents or provider responses.
  Completed and failed queue records are pruned after seven days, which also
  ends the replay window for their request IDs. Resume or account deletion removes the related jobs immediately. Saved analysis has
  its existing retention.

Production uses atomic PostgreSQL limits, including the existing AI budget
of three generation requests per candidate and 30 shared requests per minute.
Expired counters are pruned by the worker. Local and test use in-process
counters unless `RATE_LIMIT_BACKEND=postgres`. When the shared limiter cannot
be reached, rate-limited writes fail closed with 503 and can be retried. A
spent budget returns 429 with `Retry-After`. Vercel signs the client IP on
eligible API requests using `INTERNAL_PROXY_SECRET`. Set the same random,
server-only value of at least 32 characters on the Vercel web and Render API
for each environment. Production-mode workers also require the setting.
`SESSION_SECRET` is accepted for one release and warns when used. Requests
without a valid signature fall back to the existing ingress rules. Set
`TRUSTED_PROXY_HOPS` only
when the trusted ingress chain appends verified addresses and use
`TRUSTED_PROXY_CIDRS` to identify its direct peers. Restrict direct ingress
and verify the hop count in each hosting environment before enabling
forwarded client IPs.

### AI usage and extraction evaluation

Queued resume analysis records one logical job and one row for each initiated
provider call. Each call records the task, configured model, prompt version,
duration, outcome, available token counts, and estimated cost. The worker uses
one HTTP request per recorded Gemini attempt. Retries, a separately authorized
fallback, and app-level reuse remain distinguishable. A call interrupted by a
worker change can have unknown duration or usage. Existing saved analyses
without provenance remain readable.

- `GEMINI_TASK_MODELS` is an optional JSON object keyed by task name. The
  default remains `GEMINI_MODEL`. See the
  [prompt registry](apps/api/src/analysis/prompt-registry.ts) for keys and versions.
  Bump the extraction version when its prompt, schema, or evidence rules change so earlier results miss the cache.
- `GEMINI_RESUME_FALLBACK_MODEL` is optional and off by default. The alternate
  must be a different model under the same Google Gemini provider. The
  candidate must expressly permit it on that request. The worker makes at most
  one fallback call per logical job and only after a transient failure or
  timeout. The alternate receives the same redacted input and is subject to
  the same validation. A model or prompt change after submission requires a
  new request.
- `AI_MODEL_RATES_USD` is an optional JSON object keyed by Gemini model.
  Specify `input`, `output`, and, where applicable, `cachedInput` in USD per
  million tokens. The estimate charges uncached prompt tokens at the input rate,
  cached prompt tokens at their own rate, and visible output plus reported
  thinking tokens at the output rate. Missing usage or rates yield an unknown
  estimate. Provider-reported cached tokens are distinct from app-level reuse.
  Estimates are informational and omit any charges outside reported token usage.
  Use the actual billing tier's rates.
  [Gemini usage metadata](https://ai.google.dev/api/generate-content#UsageMetadata),
  [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing).
- Reuse is scoped to the owned resume, source text, candidate edit revision,
  task, prompt version and approved model configuration. The worker revalidates
  evidence before reuse and still fences the write against newer edits and
  generations. It keeps only the latest validated extraction, with no duplicate
  cached resume or prompt. Resume or account deletion removes the extraction,
  job rows and attempt records. Finished jobs and their attempts share the
  seven-day retention window.

Build and run the deterministic synthetic evaluation. The same command runs
in CI using the fake provider.

```sh
pnpm --filter @resumepilot/api build
pnpm --filter @resumepilot/api ai:evaluate
pnpm --filter @resumepilot/api ai:usage
```

The evaluation checks schema validity, expected fields, omitted information
and rejection of unsupported entries. It reports results by provider, model
and prompt version. When authorized to use a live Gemini key on synthetic data,
run `pnpm --filter @resumepilot/api ai:evaluate --gemini` separately and compare
the output with the fake run. This repo's fake evaluation needs no key.

The usage command reads the configured database and emits aggregate counts and
known subtotals. With `ERROR_MONITOR_URL` configured, the worker sends numeric
latency, failure, invalid-response, suspected-unsupported-entry and reuse
summaries through the existing HTTPS monitoring path. Summaries are scoped to
each worker's reporting window. They omit raw prompts, resumes, contact data,
provider responses, record identifiers, and keys. Other synchronous AI tasks
use the task-model configuration but are outside the queued accounting,
fallback and cache rollout.

### Career Assistant and learning roadmaps

Open **Career profile** from the workspace menu, then select **Open Career Assistant**. Create a goal for any role,
optionally link a job, and set a target date and weekly study minutes. Linked
jobs are checked for access when selected and retained on the goal as a
reference. Use the goal selector to open active and archived goals.

Enter a career question and optionally select reviewed resume skills, a saved
job comparison, or assessed interview feedback. **Preview context** shows the
sanitized question, role, timing, skill names, and topics before **Generate
plan** sends them to the configured provider. The assistant omits raw resumes,
full job descriptions, interview answers, and saved evidence excerpts. Its
recommendations describe unevidenced skills as topics to review. Editing
selected evidence or the goal invalidates an earlier preview.

Review the tasks, priorities and estimated minutes before selecting **Save
plan**. The plan fits the weekly study budget and retains completed
milestones when you regenerate. Mark milestones To Do, In Progress, or
Complete. Goals and saved plans remain available with AI disabled, including
manual plan editing. With `AI_PROVIDER=fake`, guidance is generated locally.

Learning and certification links come from the curated catalog. Its initial
entries are [MDN Learn Web Development](https://developer.mozilla.org/en-US/docs/Learn_web_development),
[OpenLearn workplace communication](https://www.open.edu/openlearn/money-business/effective-communication-the-workplace),
and [Microsoft Power BI Data Analyst Associate](https://learn.microsoft.com/en-us/credentials/certifications/data-analyst-associate/).
Salary insights show an unavailable state until a verified dataset can provide
role, location, experience band, currency, publication date, and source
attribution. The assistant does not generate salary figures.

Apply the schema with `pnpm --filter @resumepilot/api db:deploy`. No new
environment variables are required.

### Semantic Live Jobs and role exploration

Keyword search remains the default. In **Placement Cell → Live Jobs**, select
**Search by meaning as well as keywords** to enable hybrid ranking. PostgreSQL
applies visibility, status, expiry, and selected filters before ranking.
Keyword matches remain eligible, exact titles receive priority, and ties
sort by listing ID. Pagination follows ranking. When the provider or a
current index is unavailable, results fall back to keywords. Saved search
alerts retain their existing keyword rules.

**Compare** offers an explicit semantic relevance check for eligible live
listings. It sends only relevant reviewed skill names to the configured
embedding provider and stores no resume vectors. Cosine similarity appears
on a scale of −1 to 1, independently of the deterministic Job Match Score
and saved evidence.

In **Career Assistant → Explore related roles**, submit a role question to
retrieve eligible listing excerpts and get suggestions with source links.
Each suggestion must reference a retrieved listing. The API checks listing
access again before returning citations. Fewer than two usable excerpts
prompts the candidate to refine the question.

Use a fresh Compose project and volume for vector development. The regular
Compose configuration continues to support existing Alpine volumes.
Point `DATABASE_URL` at the new database before running the database commands.

```sh
POSTGRES_PORT=55435 docker compose -p resumepilot-vector -f compose.yaml -f compose.vector.yaml up -d postgres
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api db:vector
pnpm --filter @resumepilot/api build
JOB_EMBEDDINGS=fake pnpm --filter @resumepilot/api jobs:index --drain
JOB_EMBEDDINGS=fake pnpm --filter @resumepilot/api analysis:worker
```

Set `JOB_EMBEDDINGS=fake` on the API for synthetic development. Production
defaults to disabled. For an approved rollout, set `JOB_EMBEDDINGS=gemini`
on the API and worker, configure the server-side key and embedding model,
and confirm permission to send eligible listing text. The index contains
768-dimensional embeddings of listing titles, description text, and reviewed
skill and experience requirements. Private pasted jobs and resumes stay outside
the index. Hybrid search sends sanitized terms when Gemini is configured.

The existing worker schedules incremental backfill during idle analysis
iterations. Model and content revisions fence stale writes, and deleting a
listing cascades to its index entry. Failed embeddings retry up to three
times per revision and model. To retry exhausted rows after an outage, set
`attempts=0, next_attempt=now()` on the affected `job_search.embeddings`
rows where `embedding IS NULL` and `attempts >= 3`.

The optional `db:vector` SQL setup runs after the regular Prisma migrations.
The target database needs pgvector in `public` and an operator authorized to
install it. The API and worker need access to the `job_search` schema and table.
Check the extension with
`SELECT extversion FROM pg_extension WHERE extname = 'vector'`.
Local PostgreSQL 16 verification used pgvector 0.8.2. CI provisions the same image
and enables vector tests with `VERIFY_JOB_VECTOR=true`. Hosted database and
live Gemini verification remain deployment checks.
[pgvector setup](https://github.com/pgvector/pgvector) and
[Gemini embeddings](https://ai.google.dev/gemini-api/docs/embeddings).

The labeled synthetic fixture returned **1 of 3** relevant listings in the
keyword top five and **3 of 3** in the hybrid top five. Closed, expired, and
restricted listings were excluded. The result measures this fixture only.

## Platform administration

Apply the committed migration, register an operator account, and run the
provisioning command with the target database configured. Run this command from
a trusted operator shell with database access. Verify control of the account
before granting it access.

```bash
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api admin:provision operator@example.test
```

Sign in normally and open **Platform operations** from the account menu, or
visit `/admin`. Platform admin and campus roles are separate. Account status
changes require a reason category. Suspension revokes sessions and blocks new
sign-ins. The last active platform admin cannot be suspended or delete their
account. Provisioning, status changes, feedback state changes, and flag changes
record actor, target, timestamp, and structured change details. CLI events have
an operator-source marker and no web session actor.

Candidates submit feedback in Account settings. Only platform admins can read
the review queue. Account deletion removes the candidate's feedback content.
The `candidateFeedback` flag pauses new submissions while preserving the
review queue. The Admin page lists the registered and active prompt versions.
Change templates in the checked-in prompt registry and deploy them with a
version bump. Model overrides still use the existing environment configuration.

### Operations metrics

| Measure               | Definition                                                                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Analysis volume       | Retained logical jobs created in the inclusive UTC date range, grouped by current outcome. Reused results are counted separately from provider attempts.                                                     |
| Queue depth           | Jobs currently queued or running, regardless of the selected dates.                                                                                                                                          |
| Failed jobs           | Up to 20 most recent failures finished in the date range, showing job ID, safe category, task and attempt count.                                                                                             |
| API volume and errors | Completed HTTP responses grouped into UTC hours, including health and admin traffic. The 5xx rate divides 5xx responses by all recorded responses. 4xx responses are shown separately.                       |
| AI telemetry          | Resume-analysis provider attempts created in the window, including retries and fallback. Mean latency uses measured attempts only. Tokens and estimated USD show known subtotals and missing-attempt counts. |
| Activity              | Retained accounts, resumes, saved reports, and tracked applications created in the window.                                                                                                                   |
| Service health        | The responding API and its current database readiness. Queue state describes work in progress. Independent worker and external provider uptime are unavailable here.                                         |
| Model evaluations     | Up to 20 recorded synthetic evaluations in the window, with model, prompt version, fixture coverage, and result.                                                                                             |

The default range is seven UTC calendar days ending today, with a 90-day query
limit. The resume-analysis filter keeps queue and AI views and omits global API
and product activity totals. Measurements without recorded data show as unavailable. API counters are buffered for five seconds and shared in
PostgreSQL across API instances. An interrupted process or database write failure
can lose a batch. Counters hold only response classes and totals, with no paths,
headers, identities, or bodies. Configure operational table retention for your
environment. No automatic retention policy is enabled for counters or the admin
audit, and deleted source records follow the existing job and telemetry lifecycle.

Run a synthetic evaluation with `--record` to show its aggregate result on the
Admin page. Recording retains model, prompt version, check outcome, and fixture
counts. The command defaults to the fake provider. Add `--gemini` only for an
authorized live evaluation.

```bash
pnpm --filter @resumepilot/api build
pnpm --filter @resumepilot/api ai:evaluate --record
pnpm test:e2e e2e/admin-operations.spec.mjs
```

## Plans, usage, and sandbox billing

Apply migrations and run the API and the existing analysis worker. Existing
accounts start on Free without a subscription record. A verified paid period
grants Premium through its end time.

```bash
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api analysis:worker
```

- `AI_FREE_MONTHLY` and `AI_PREMIUM_MONTHLY` set per-account allowances. Usage
  resets at 00:00 UTC on the first of the month. Upgrades increase the current
  month's limit and retain already-used requests.
- One unit is reserved for an accepted queued job or a synchronous AI action.
  Worker retries, fallback attempts, and replays using the same enqueue
  request ID reuse the original reservation. A new request that reuses cached
  output still counts once. Accepted requests keep their reservation after
  failure or cancellation. Deleting a source or report does not credit usage.
- Candidate-triggered semantic lookups reserve a unit before embedding.
  Grounded career exploration uses that reservation for its answer as well.
  When embedding is unavailable, keyword discovery stays available. Catalog
  indexing and operator evaluations do not use a candidate's allowance.
  Saved records remain readable when the allowance is exhausted.
- `BILLING_MODE=disabled` is the default. Set `BILLING_MODE=sandbox` to offer
  configured test prices. Fake checkout requires `NODE_ENV=test`.
  Live-provider keys and live Stripe events are rejected.
- `BILLING_OFFERS` is JSON keyed by `stripe` or `razorpay`, then `month` or
  `year`. Each offer takes the provider price or plan `id`, `amount` in
  minor units, and uppercase `currency`. Razorpay optionally takes
  `totalCount` for the finite cycle count. The API verifies the configured
  price and interval against the provider before creating checkout.
- Stripe needs `STRIPE_TEST_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Razorpay
  needs `RAZORPAY_TEST_KEY_ID`, `RAZORPAY_TEST_KEY_SECRET`, and
  `RAZORPAY_WEBHOOK_SECRET`. Store keys in the API and worker secret settings.
  Include only offers for providers your sandbox account can use.

Example shape with placeholder provider IDs:

```json
{
  "stripe": {
    "month": { "id": "price_replace_month", "amount": 900, "currency": "USD" },
    "year": { "id": "price_replace_year", "amount": 9000, "currency": "USD" }
  },
  "razorpay": {
    "month": {
      "id": "plan_replace_month",
      "amount": 49900,
      "currency": "INR",
      "totalCount": 12
    },
    "year": {
      "id": "plan_replace_year",
      "amount": 499000,
      "currency": "INR",
      "totalCount": 3
    }
  }
}
```

### Webhooks and reconciliation

Register test HTTPS webhook endpoints directly on the API at
`/v1/billing/webhooks/stripe` and `/v1/billing/webhooks/razorpay`.
Use Stripe Checkout completion, asynchronous payment success and expiry,
subscription create/update/delete, and invoice paid/payment-failed/voided
events. For Razorpay use subscription authenticated, activated, charged,
pending, halted, cancelled, completed, updated, paused, and resumed.
The receiver validates the signature against the original body and stores
event references for the worker. The worker fetches provider state and recent
invoices instead of using a webhook or browser redirect as proof of payment.
Provider documents describe the
[Stripe webhook flow](https://docs.stripe.com/webhooks) and
[Razorpay webhook delivery](https://razorpay.com/docs/webhooks).

Checkout return remains pending until reconciliation records paid access.
Renewals extend access through paid invoice coverage. Failed renewals leave
access available through the last paid period. Candidate cancellation stops
recurring billing at the provider when confirmed and keeps local access
through that paid period. Settings shows provider-issued invoice links where
available. Reconciliation also records a sandbox invoice PDF for each positive,
verified payment with a provider-supplied period end. Earlier payments require
reconciliation with period information before a PDF is available. Invoices are
private to the account and are deleted with it. The PDFs do not calculate tax.
Use the provider-issued invoice for tax information. Tax treatment and fiscal
invoice requirements need review before enabling live billing.
Account deletion requires resolving any open checkout or recurring
subscription first, and removes local subscription and payment records.
The app does not alter financial retention at the providers.

Only one checkout slot exists per account across providers. A provider
timeout leaves an uncertain checkout blocked so a retry cannot create a second
subscription. Inspect the test-provider dashboard using the local subscription
ID stored as checkout metadata. Cancel or expire any open provider checkout
and replay its verified event. If the provider confirms no checkout exists
and cannot send an event, an authorized database operator must verify provider
state before clearing the stuck reservation. Admin subscriptions displays safe
reconciliation categories and can retry terminal event failures, recording the
action in the operations audit. Signed event references and retry metadata are
retained for deduplication. Raw webhook bodies and credentials are not stored.

The local Playwright billing smoke uses fake checkout and a signed fixture.
It does not contact Stripe or Razorpay. Verify checkout, webhooks, invoices,
failed renewal, and cancellation independently with test accounts for each
provider before enabling hosted sandbox offers.

For release smoke, load, backup, restore, and rollback commands, see the [release operations runbook](docs/release-operations.md).

## Application preparation

Open **Prepare an application** from Compare. Choose a saved resume or
published builder version and a private, practice, or eligible live job.
If the resume profile is missing, the plan links to resume analysis and
candidate review. Private jobs can be reviewed or analyzed in Jobs. Match
evidence uses the existing deterministic scorer and consumes no AI allowance.

The plan lists selected evidence and a separate approval for tailoring,
interview practice, and a career learning plan. Each approved step reserves
one AI request. Retries and recovery carry the original reservation. The
existing analysis worker runs these steps. It rechecks current ownership,
job visibility, provider choice, and the approved revision. Cancellation
skips queued work and discards results from in-flight work. A failed step
can be retried up to the three-claim limit without rerunning completed steps.

Tailoring produces grounded suggestions for candidate review. Select the
suggestions to keep and explicitly publish a new, immutable version through
the resume builder. The workflow switches to that version, and subsequent
approvals use its profile. The original remains available. Deleting a plan
removes its suggestions and practice results. Versions the candidate published
into the resume library have their normal resume lifecycle. Deleting the
source or active resume, or deleting the account, removes the workflow.

Use fake AI for the synthetic demo and evaluation. Apply the database
migration before starting the API and worker. For a manual demo, run
`pnpm --filter @resumepilot/api analysis:worker` alongside the apps.
Run the automated evaluation and browser smoke on an isolated test database.
The evaluation advances the queue itself, and Playwright starts its own worker.

```bash
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api db:seed
API_INTERNAL_ORIGIN=http://127.0.0.1:44009 pnpm build
pnpm --filter @resumepilot/api ai:evaluate:workflow
pnpm test:e2e e2e/preparation.spec.mjs
```

For the demo, choose a resume with reviewed skills and a project, open the
plan against a job, inspect the match evidence, approve Tailoring, accept
one suggestion, publish a version, and approve Interview practice. Refresh
to reopen the steps and answers. The fake-provider evaluation tests
grounded valid recipes and rejected unsupported recipes, plus the approval
boundary and review-to-save flow. It also runs within the API suite in CI.

### Company job source registry

Platform administrators can register a company board in **Platform operations → Company job boards**. Enter the board slug from the provider's documentation. New entries start disabled. Enabling a board makes it eligible for a future authorized sync integration. Disabling or removing a board closes its imported listings and retains their records for existing applications.

Company sync integrations use `company:<registry UUID>` as the existing source key. The sync will only persist results for a registered, enabled board. The registry requires the `20261222100000_job_source_companies` migration and has no new environment variables.

The public board APIs document access to published customer listings. The registry ships without live adapters while third-party ingestion, retention, and republication rights are unconfirmed for this catalog.
