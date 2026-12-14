-- AlterTable
ALTER TABLE "job_descriptions" ADD COLUMN     "practice" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "saved_analyses" ADD COLUMN     "practice" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "campus_name" VARCHAR(120);

-- Only backfill direct practice reports; earlier private copies have no source marker.
UPDATE "saved_analyses" SET "practice" = true WHERE "job_source" = 'sample';
