-- AlterTable
ALTER TABLE "resume_analyses" ADD COLUMN     "cache_key" CHAR(64),
ADD COLUMN     "provenance" JSONB;

-- AlterTable
ALTER TABLE "resume_analysis_jobs" ADD COLUMN     "allow_fallback" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "configuration_key" CHAR(64),
ADD COLUMN     "provenance" JSONB,
ADD COLUMN     "reused" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ai_provider_attempts" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "claim" INTEGER NOT NULL,
    "fallback" BOOLEAN NOT NULL DEFAULT false,
    "task" VARCHAR(40) NOT NULL,
    "provider" VARCHAR(10) NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "prompt_version" VARCHAR(50) NOT NULL,
    "outcome" VARCHAR(16) NOT NULL DEFAULT 'started',
    "duration_ms" INTEGER,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "thinking_tokens" INTEGER,
    "cached_input_tokens" INTEGER,
    "total_tokens" INTEGER,
    "estimated_usd" DECIMAL(20,12),
    "unsupported" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_provider_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_provider_attempts_created_at_idx" ON "ai_provider_attempts"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ai_provider_attempts_job_id_claim_fallback_key" ON "ai_provider_attempts"("job_id", "claim", "fallback");

-- AddForeignKey
ALTER TABLE "ai_provider_attempts" ADD CONSTRAINT "ai_provider_attempts_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "resume_analysis_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
