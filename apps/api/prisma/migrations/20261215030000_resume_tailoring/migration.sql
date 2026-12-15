ALTER TABLE "resumes" ADD COLUMN "source_resume_id" UUID, ADD COLUMN "tailoring" JSONB;
CREATE INDEX "resumes_source_resume_id_idx" ON "resumes"("source_resume_id");
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_source_resume_id_fkey" FOREIGN KEY ("source_resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
