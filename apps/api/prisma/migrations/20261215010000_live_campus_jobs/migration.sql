-- AlterEnum
ALTER TYPE "campus_job_status" ADD VALUE 'closed';

-- AlterTable
ALTER TABLE "campus_jobs" ADD COLUMN     "application_url" VARCHAR(2048),
ADD COLUMN     "closing_date" DATE,
ADD COLUMN     "employment_type" VARCHAR(80),
ADD COLUMN     "posting_date" DATE,
ADD COLUMN     "work_mode" VARCHAR(80);
