-- CreateEnum
CREATE TYPE "ApplicationOutcome" AS ENUM ('offer_received', 'rejected', 'withdrawn');

-- AlterTable
ALTER TABLE "account_notices" ADD COLUMN     "application_id" UUID,
ADD COLUMN     "reminder_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "external_source" VARCHAR(120),
ADD COLUMN     "interview_at" TIMESTAMP(3),
ADD COLUMN     "interview_notes" TEXT,
ADD COLUMN     "interview_timezone" VARCHAR(80),
ADD COLUMN     "outcome" "ApplicationOutcome";

-- AlterTable
ALTER TABLE "campus_jobs" ADD COLUMN     "external_id" VARCHAR(200),
ADD COLUMN     "last_checked_at" TIMESTAMP(3),
ADD COLUMN     "provider" VARCHAR(120),
ALTER COLUMN "cell_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "application_events" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "kind" VARCHAR(32) NOT NULL,
    "details" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_sync_runs" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(120) NOT NULL,
    "outcome" VARCHAR(16) NOT NULL,
    "checked" INTEGER NOT NULL,
    "errors" TEXT[],
    "completed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "application_events_application_id_created_at_id_idx" ON "application_events"("application_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "job_sync_runs_provider_completed_at_idx" ON "job_sync_runs"("provider", "completed_at");

-- CreateIndex
CREATE UNIQUE INDEX "account_notices_application_id_reminder_at_key" ON "account_notices"("application_id", "reminder_at");

-- CreateIndex
CREATE UNIQUE INDEX "campus_jobs_provider_external_id_key" ON "campus_jobs"("provider", "external_id");

-- AddForeignKey
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_notices" ADD CONSTRAINT "account_notices_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "campus_jobs" ADD CONSTRAINT "campus_jobs_source_owner_check" CHECK (
    ("cell_id" IS NOT NULL AND "provider" IS NULL AND "external_id" IS NULL)
    OR ("cell_id" IS NULL AND "provider" IS NOT NULL AND "external_id" IS NOT NULL)
);
