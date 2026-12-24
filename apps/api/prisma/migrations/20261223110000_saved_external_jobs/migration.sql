CREATE TABLE "saved_external_jobs" (
  "id" UUID PRIMARY KEY,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "url" VARCHAR(2048) NOT NULL,
  "title" VARCHAR(120),
  "company" VARCHAR(120),
  "notes" VARCHAR(2000),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "saved_external_jobs_user_id_created_at_idx" ON "saved_external_jobs"("user_id", "created_at");
