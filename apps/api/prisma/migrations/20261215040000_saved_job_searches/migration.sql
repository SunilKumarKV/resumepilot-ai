-- CreateEnum
CREATE TYPE "JobDigestFrequency" AS ENUM ('daily', 'weekly');

-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "campus_job_id" UUID;

-- CreateTable
CREATE TABLE "saved_job_searches" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "filters" JSONB NOT NULL,
    "frequency" "JobDigestFrequency",
    "timezone" VARCHAR(80) NOT NULL DEFAULT 'UTC',
    "deadline_reminders" BOOLEAN NOT NULL DEFAULT false,
    "next_check_at" TIMESTAMP(3),
    "matched_job_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saved_job_searches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "event_key" VARCHAR(24) NOT NULL,
    "search_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_job_searches_user_id_updated_at_id_idx" ON "saved_job_searches"("user_id", "updated_at", "id");

-- CreateIndex
CREATE INDEX "saved_job_searches_next_check_at_idx" ON "saved_job_searches"("next_check_at");

-- CreateIndex
CREATE INDEX "job_notifications_user_id_created_at_id_idx" ON "job_notifications"("user_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "job_notifications_job_id_idx" ON "job_notifications"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_notifications_user_id_job_id_event_key_key" ON "job_notifications"("user_id", "job_id", "event_key");

-- CreateIndex
CREATE INDEX "applications_campus_job_id_idx" ON "applications"("campus_job_id");

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_campus_job_id_fkey" FOREIGN KEY ("campus_job_id") REFERENCES "campus_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_job_searches" ADD CONSTRAINT "saved_job_searches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_notifications" ADD CONSTRAINT "job_notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_notifications" ADD CONSTRAINT "job_notifications_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "campus_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
