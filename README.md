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

- Node.js 24 LTS. With nvm installed, run `nvm install && nvm use` in the checkout.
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
| API runtime and smoke tests | Root `.env` or exported variables. The runtime validates `DATABASE_URL` and optional `API_PORT` (default 4000) at startup. |
| Prisma CLI | Root `.env` or exported `DATABASE_URL` through the API's Prisma config. |
| Web | No environment variables are required. Next.js reads any future app-specific dotenv files from `apps/web`. |

Exported environment variables take precedence over dotenv defaults. The database URL and credentials belong in the API and Compose configuration.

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

The API smoke tests assert liveness, readiness against a migrated database, and HTTP 503 when the database connection fails.

## Roadmap

PR 01 provides the monorepo foundation. The 17 product features below are planned.

| Feature | Status |
| --- | --- |
| 01. Student registration and sign-in | Planned |
| 02. Student profiles and target roles | Planned |
| 03. PDF resume upload and storage | Planned |
| 04. Resume text extraction | Planned |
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
