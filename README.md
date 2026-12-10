# ResumePilot AI

AI resume analysis and explainable job matching for students and freshers. ResumePilot AI helps users analyze their resumes, understand how they match a job description, and decide what to improve. This is an individual third-semester MCA project.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `apps/web` | Next.js App Router frontend with React, strict TypeScript, and Tailwind CSS |
| `apps/api` | NestJS REST API with strict TypeScript, organized into application modules |
| `apps/api/prisma` | PostgreSQL schema and versioned Prisma migrations |
| `compose.yaml` | Local PostgreSQL service and persistent development volume |
| `.github/workflows/ci.yml` | Pull request and main-branch verification |
| `pnpm-workspace.yaml`, `pnpm-lock.yaml` | Workspace configuration and the root dependency lockfile |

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
pnpm dev
```

Open the [web app](http://localhost:3000). The API listens on port 4000 by default. To start one app on its own, run `pnpm --filter @resumepilot/web dev` or `pnpm --filter @resumepilot/api dev`.

Use `pnpm --filter @resumepilot/api db:migrate --name add_feature` after changing the Prisma schema during development, replacing `add_feature` with a descriptive migration name. Commit the generated migration. Use `db:deploy` to apply committed migrations in a fresh checkout or in CI.

Use `docker compose stop` to stop PostgreSQL while keeping local data. To use a different database host port, update both `POSTGRES_PORT` and the port in `DATABASE_URL` in the root `.env`.

### Environment files

| Consumer | Source |
| --- | --- |
| Docker Compose | Root `.env` supplies `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, and optional `POSTGRES_PORT` (default 5432). |
| API runtime and smoke tests | Root `.env` or exported variables. The runtime validates `DATABASE_URL`, `API_PORT` (default 4000), and `WEB_ORIGIN` (default `http://localhost:3000`) at startup. |
| Prisma CLI | Root `.env` or exported `DATABASE_URL` through the API's Prisma config. |
| Web | Set optional server-only `API_INTERNAL_ORIGIN` in `apps/web/.env.local` or the web process environment. It defaults to `http://127.0.0.1:4000`. Set it before building and running Next.js when using a different API origin. |

Exported environment variables take precedence over dotenv defaults. The database URL and credentials belong in the API and Compose configuration.

### Candidate signup

1. Open [Create your account](http://localhost:3000/register). Enter a display name, email, and password of at least 12 characters.
2. Sign in from [the login page](http://localhost:3000/login).
3. Set your target job roles and experience level on [Career profile](http://localhost:3000/profile), then save. Sign out and sign back in to see your saved preferences.

Browsers call the Next.js origin at `/api/auth/*`, `/api/profile`, and `/api/resumes`. Next.js forwards those routes to the NestJS API. Set `WEB_ORIGIN` to the exact browser-facing scheme, hostname, and port, without a trailing slash. Use `localhost` for the defaults. For production, set `NODE_ENV=production`, use an HTTPS `WEB_ORIGIN`, and keep NestJS behind Next.js on the private network. The session cookie is HttpOnly and SameSite=Lax. Production adds Secure, and sessions expire after seven days.

Registration and login allow five requests per normalized email and action per minute, with a shared limit of 60 requests per minute per API process. The limits apply to a single API instance. An installation with multiple API instances needs a shared limiter.

### Resume uploads

Sign in and open [Resumes](http://localhost:3000/resumes) to upload one unencrypted, text-based PDF per request. Files must be **5 MiB or smaller**. Image-only scans need a text layer. Upload a text-based PDF or export the original document as PDF. Extraction is limited to 30 pages, 250,000 characters, and eight seconds per file.

Each upload gets its own ID. PostgreSQL retains the candidate association, display filename, file size, creation time, and extracted plain text. The API parses the original in memory and releases it after extraction. The library is private to the signed-in candidate, and deleting a resume removes its saved text and metadata.

### Health checks

| Local endpoint | Expected response |
| --- | --- |
| [GET /health](http://localhost:4000/health) | HTTP 200 with `{"status":"ok"}` while the API is running |
| [GET /ready](http://localhost:4000/ready) | HTTP 200 with `{"status":"ready"}` when the migrated database responds. HTTP 503 with `{"status":"unavailable"}` if the database check fails. |

To verify the failure path with the API still running, stop PostgreSQL with `docker compose stop postgres` and run `curl -i http://localhost:4000/ready`. Restart PostgreSQL with `docker compose up -d --wait` and repeat the request to verify recovery.

### Verification

With PostgreSQL running and the committed migrations applied, run the same checks as CI.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The API tests cover liveness, readiness, account creation and authentication, session expiry and revocation, profile ownership, input validation, and Origin checks. Resume tests use synthetic PDFs and cover extraction, upload limits, ownership, and deletion.

## Roadmap

PR 01 provides the monorepo foundation. PR 02 implements candidate accounts and career profiles. PR 03 implements private PDF ingestion and text preview. Structured AI analysis is planned for PR 04, and placement coordinator access is scheduled for PR 15.

| Feature | Status |
| --- | --- |
| 01. Student registration and sign-in | Implemented in PR 02 |
| 02. Student profiles and target roles | Implemented in PR 02 |
| 03. PDF resume upload and private library | Implemented in PR 03 |
| 04. Resume text extraction | Implemented in PR 03 |
| 05. Structured resume analysis | Planned |
| 06. Job description entry and management | Planned |
| 07. Job requirement extraction | Planned |
| 08. Resume and job skill normalization | Planned |
| 09. Resume-to-job match scoring | Planned |
| 10. Match score explanations | Planned |
| 11. Missing skill and keyword analysis | Planned |
| 12. AI-assisted resume improvement recommendations | Planned |
| 13. Bullet point rewrite suggestions | Planned |
| 14. Analysis history and resume version comparison | Planned |
| 15. Placement opportunity tracking | Planned |
| 16. Application status tracking | Planned |
| 17. Placement progress dashboard | Planned |
