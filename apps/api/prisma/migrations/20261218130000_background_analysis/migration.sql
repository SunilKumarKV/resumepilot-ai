-- AlterTable
ALTER TABLE "resume_analyses" ADD COLUMN     "generation_version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "rate_buckets" (
    "key" CHAR(64) NOT NULL,
    "count" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rate_buckets_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "resume_analysis_jobs" (
    "id" UUID NOT NULL,
    "resume_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "provider" VARCHAR(10) NOT NULL,
    "edit_version" INTEGER NOT NULL,
    "generation_version" INTEGER NOT NULL,
    "state" VARCHAR(10) NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease_until" TIMESTAMP(3),
    "lease_token" UUID,
    "failure" VARCHAR(32),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "resume_analysis_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rate_buckets_expires_at_idx" ON "rate_buckets"("expires_at");

-- CreateIndex
CREATE INDEX "resume_analysis_jobs_resume_id_created_at_id_idx" ON "resume_analysis_jobs"("resume_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "resume_analysis_jobs_state_available_at_idx" ON "resume_analysis_jobs"("state", "available_at");

-- CreateIndex
CREATE INDEX "resume_analysis_jobs_state_lease_until_idx" ON "resume_analysis_jobs"("state", "lease_until");

-- CreateIndex
CREATE INDEX "resume_analysis_jobs_finished_at_idx" ON "resume_analysis_jobs"("finished_at");

-- CreateIndex
CREATE UNIQUE INDEX "resume_analysis_jobs_resume_id_request_id_key" ON "resume_analysis_jobs"("resume_id", "request_id");

-- AddForeignKey
ALTER TABLE "resume_analysis_jobs" ADD CONSTRAINT "resume_analysis_jobs_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "resume_analysis_jobs_one_active_idx" ON "resume_analysis_jobs" ("resume_id")
  WHERE "state" IN ('queued', 'running');

ALTER TABLE "resume_analysis_jobs" ADD CONSTRAINT "resume_analysis_jobs_state_check"
  CHECK ("state" IN ('queued', 'running', 'succeeded', 'failed'));
