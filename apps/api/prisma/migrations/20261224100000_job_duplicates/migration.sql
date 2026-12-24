ALTER TABLE "campus_jobs" ADD COLUMN "duplicate_of_id" UUID
  REFERENCES "campus_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "campus_jobs_duplicate_of_id_idx" ON "campus_jobs"("duplicate_of_id");
