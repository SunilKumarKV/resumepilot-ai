-- CreateEnum
CREATE TYPE "saved_job_source" AS ENUM ('private', 'sample');

-- CreateTable
CREATE TABLE "saved_analyses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "resume_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "comparison_token" CHAR(64) NOT NULL,
    "job_id" UUID NOT NULL,
    "job_source" "saved_job_source" NOT NULL,
    "job_title" VARCHAR(120) NOT NULL,
    "resume_name" VARCHAR(255) NOT NULL,
    "score" INTEGER,
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_analyses_user_id_created_at_id_idx" ON "saved_analyses"("user_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "saved_analyses_resume_id_idx" ON "saved_analyses"("resume_id");

-- CreateIndex
CREATE UNIQUE INDEX "saved_analyses_user_id_request_id_key" ON "saved_analyses"("user_id", "request_id");

-- AddForeignKey
ALTER TABLE "saved_analyses" ADD CONSTRAINT "saved_analyses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_analyses" ADD CONSTRAINT "saved_analyses_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
