-- CreateEnum
CREATE TYPE "application_stage" AS ENUM ('to_apply', 'applied', 'interview', 'closed');

-- CreateTable
CREATE TABLE "applications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "request_fingerprint" CHAR(64) NOT NULL,
    "job_title" VARCHAR(120) NOT NULL,
    "company" VARCHAR(120),
    "sample" BOOLEAN NOT NULL,
    "stage" "application_stage" NOT NULL DEFAULT 'to_apply',
    "resume_id" UUID,
    "resume_selected" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "applications_user_id_updated_at_id_idx" ON "applications"("user_id", "updated_at", "id");

-- CreateIndex
CREATE INDEX "applications_resume_id_idx" ON "applications"("resume_id");

-- CreateIndex
CREATE UNIQUE INDEX "applications_user_id_request_id_key" ON "applications"("user_id", "request_id");

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
