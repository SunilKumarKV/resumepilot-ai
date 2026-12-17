-- AlterTable
ALTER TABLE "resumes" ADD COLUMN     "builder_draft" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "editor_snapshot" JSONB;
