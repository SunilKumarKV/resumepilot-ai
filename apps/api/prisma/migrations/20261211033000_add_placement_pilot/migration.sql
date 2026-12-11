-- CreateEnum
CREATE TYPE "placement_role" AS ENUM ('coordinator', 'student');

-- CreateEnum
CREATE TYPE "campus_job_status" AS ENUM ('draft', 'published', 'archived');

-- AlterEnum
ALTER TYPE "saved_job_source" ADD VALUE 'campus';

-- CreateTable
CREATE TABLE "placement_cells" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "placement_cells_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "placement_memberships" (
    "cell_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "placement_role" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "placement_memberships_pkey" PRIMARY KEY ("cell_id","user_id")
);

-- CreateTable
CREATE TABLE "placement_invitations" (
    "id" UUID NOT NULL,
    "cell_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "token_digest" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "redeemed_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "placement_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campus_jobs" (
    "id" UUID NOT NULL,
    "cell_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" TEXT NOT NULL,
    "company" VARCHAR(120),
    "location" VARCHAR(120),
    "required_skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "preferred_skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minimum_experience_years" DOUBLE PRECISION,
    "experience_note" VARCHAR(240),
    "status" "campus_job_status" NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campus_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_sharing_grants" (
    "report_id" UUID NOT NULL,
    "cell_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_sharing_grants_pkey" PRIMARY KEY ("report_id","cell_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "placement_cells_slug_key" ON "placement_cells"("slug");

-- CreateIndex
CREATE INDEX "placement_memberships_user_id_role_idx" ON "placement_memberships"("user_id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "placement_invitations_token_digest_key" ON "placement_invitations"("token_digest");

-- CreateIndex
CREATE INDEX "placement_invitations_cell_id_created_at_idx" ON "placement_invitations"("cell_id", "created_at");

-- CreateIndex
CREATE INDEX "campus_jobs_cell_id_status_updated_at_idx" ON "campus_jobs"("cell_id", "status", "updated_at");

-- CreateIndex
CREATE INDEX "report_sharing_grants_cell_id_student_id_idx" ON "report_sharing_grants"("cell_id", "student_id");

-- AddForeignKey
ALTER TABLE "placement_memberships" ADD CONSTRAINT "placement_memberships_cell_id_fkey" FOREIGN KEY ("cell_id") REFERENCES "placement_cells"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "placement_memberships" ADD CONSTRAINT "placement_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "placement_invitations" ADD CONSTRAINT "placement_invitations_cell_id_fkey" FOREIGN KEY ("cell_id") REFERENCES "placement_cells"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campus_jobs" ADD CONSTRAINT "campus_jobs_cell_id_fkey" FOREIGN KEY ("cell_id") REFERENCES "placement_cells"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_sharing_grants" ADD CONSTRAINT "report_sharing_grants_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "saved_analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_sharing_grants" ADD CONSTRAINT "report_sharing_grants_cell_id_student_id_fkey" FOREIGN KEY ("cell_id", "student_id") REFERENCES "placement_memberships"("cell_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
