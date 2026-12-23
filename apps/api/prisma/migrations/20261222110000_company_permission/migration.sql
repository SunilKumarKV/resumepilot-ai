CREATE TYPE "JobSourcePermissionBasis" AS ENUM ('company_permission', 'partner_program', 'terms_reviewed');
ALTER TABLE "job_source_companies"
  ADD COLUMN "permission_basis" "JobSourcePermissionBasis",
  ADD COLUMN "permission_note" TEXT NOT NULL DEFAULT '';
UPDATE "job_source_companies" SET "enabled" = false;
UPDATE "campus_jobs" SET "status" = 'closed' WHERE "status" = 'published' AND "cell_id" IS NULL
  AND "provider" IN (SELECT 'company:' || "id"::text FROM "job_source_companies");
ALTER TABLE "job_source_companies" ADD CONSTRAINT "job_source_companies_permission_required"
  CHECK (NOT "enabled" OR ("permission_basis" IS NOT NULL AND "permission_note" ~ '[^[:space:]]'));
