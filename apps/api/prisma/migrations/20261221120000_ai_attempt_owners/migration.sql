ALTER TABLE "ai_provider_attempts" ALTER COLUMN "job_id" DROP NOT NULL;
ALTER TABLE "ai_provider_attempts" ADD COLUMN "user_id" UUID;
ALTER TABLE "ai_provider_attempts"
  ADD CONSTRAINT "ai_provider_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ai_provider_attempts_owner_check" CHECK (("job_id" IS NULL) <> ("user_id" IS NULL));
CREATE INDEX "ai_provider_attempts_user_id_idx" ON "ai_provider_attempts"("user_id");
