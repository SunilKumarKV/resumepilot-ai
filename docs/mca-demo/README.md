# ResumePilot AI MCA viva demo

## Local setup

Use a dedicated local PostgreSQL database. Copy the root environment example to `.env`, set `AI_PROVIDER=fake`, and leave `GEMINI_API_KEY` blank.

```sh
pnpm install --frozen-lockfile
docker compose up -d --wait
pnpm --filter @resumepilot/api db:deploy
pnpm --filter @resumepilot/api db:seed
pnpm dev
```

Open [the local website](http://localhost:3000). Use synthetic accounts and the [before resume](fixtures/resume-before.pdf), [after resume](fixtures/resume-after.pdf), and [Junior Developer sample job](fixtures/junior-developer.md). The provider runs locally.

## Six-minute walkthrough

| Time | What to show |
| --- | --- |
| 0:00–0:45 | Open the homepage, select **Analyze your resume**, sign in, and show the empty dashboard's upload action. |
| 0:45–1:45 | Upload both PDFs. Open the before resume, review the parser checks, run **Analyze Resume**, and review the structured skills for both uploads. |
| 1:45–3:05 | Compare the before resume with **Junior Developer**. Inspect the missing Git evidence, save the report, and open **Compare Versions**. Compare before and after against the same job. |
| 3:05–4:00 | Reopen the saved before report, show its original score, and download the PDF. Show the distinction between private, campus, and practice listings. |
| 4:00–5:25 | Switch between the coordinator and student browser profiles. Open the campus report as coordinator after the student shares it. Revoke as student and reload the coordinator report. |
| 5:25–6:00 | Explain the ownership boundary, deterministic scoring, saved snapshots, and why demo data is synthetic. |

The before version scores **50%** and the after version scores **89%**, an increase of **39 percentage points**. JavaScript and JS normalize to the same skill. Git is the newly evidenced required skill. React is present in both versions, SQL is absent, and the job requires zero years of experience.

Prepare the campus segment before the viva. Register a coordinator and a student using separate browser profiles. Provision the coordinator using the command in the [placement setup](../../README.md#placement-cell-pilot). Publish a campus listing with JavaScript and Git as required skills. Create an invite for the student account, copy the link, join in the student profile, and save a comparison for the campus job. The coordinator review contains only the shared summary.

## Architecture

```mermaid
flowchart LR
  Browser -->|HTTPS and session cookie| Next["Next.js website and workspace"]
  Next -->|same-origin API proxy| Nest["NestJS API"]
  Nest -->|Prisma| DB[("PostgreSQL")]
  Nest -->|bounded PDF worker| Worker["PDF text extraction"]
  Nest -->|explicit analysis request| Provider["Fake provider or Gemini"]
  Nest -->|saved snapshot| PDF["PDF report renderer"]
```

## Data relationships

```mermaid
erDiagram
  USER ||--o{ SESSION : authenticates
  USER ||--o| CAREER_PROFILE : owns
  USER ||--o{ RESUME : uploads
  RESUME ||--o| RESUME_ANALYSIS : contains
  USER ||--o{ JOB_DESCRIPTION : saves
  USER ||--o{ APPLICATION : tracks
  RESUME o|--o{ APPLICATION : references
  RESUME ||--o{ SAVED_ANALYSIS : snapshots
  USER ||--o{ SAVED_ANALYSIS : owns
  PLACEMENT_CELL ||--o{ MEMBERSHIP : scopes
  USER ||--o{ MEMBERSHIP : joins
  PLACEMENT_CELL ||--o{ CAMPUS_JOB : publishes
  PLACEMENT_CELL ||--o{ INVITATION : issues
  MEMBERSHIP ||--o{ REPORT_SHARING_GRANT : authorizes
  SAVED_ANALYSIS ||--o{ REPORT_SHARING_GRANT : exposes_summary
```

[Version comparison](screenshots/version-comparison.png) · [Mobile dashboard](screenshots/dashboard-mobile.png) · [Coordinator report](screenshots/coordinator-mobile.png)

[Release verification and beta gates](../release-verification.md)
