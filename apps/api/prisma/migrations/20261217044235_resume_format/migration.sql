-- CreateEnum
CREATE TYPE "resume_format" AS ENUM ('pdf', 'docx');

-- AlterTable
ALTER TABLE "resumes" ADD COLUMN     "format" "resume_format" NOT NULL DEFAULT 'pdf';
