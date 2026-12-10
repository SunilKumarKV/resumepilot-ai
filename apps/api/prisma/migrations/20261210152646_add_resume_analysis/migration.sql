-- CreateTable
CREATE TABLE "resume_analyses" (
    "resume_id" UUID NOT NULL,
    "extraction" JSONB,
    "extracted_at" TIMESTAMP(3),
    "edited_at" TIMESTAMP(3),
    "edits" JSONB,
    "edit_version" INTEGER NOT NULL DEFAULT 0,
    "generation_token" UUID,
    "generation_until" TIMESTAMP(3),

    CONSTRAINT "resume_analyses_pkey" PRIMARY KEY ("resume_id")
);

-- AddForeignKey
ALTER TABLE "resume_analyses" ADD CONSTRAINT "resume_analyses_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
