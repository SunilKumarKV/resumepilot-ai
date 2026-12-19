-- CreateEnum
CREATE TYPE "WorkflowStepKind" AS ENUM ('tailoring', 'interview', 'career');

-- CreateEnum
CREATE TYPE "WorkflowStepState" AS ENUM ('queued', 'running', 'failed', 'completed', 'skipped');

-- CreateTable
CREATE TABLE "application_workflows" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "source_resume_id" UUID NOT NULL,
    "resume_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "job_source" "saved_job_source" NOT NULL,
    "revision" CHAR(64) NOT NULL,
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_workflow_steps" (
    "id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "kind" "WorkflowStepKind" NOT NULL,
    "state" "WorkflowStepState" NOT NULL DEFAULT 'queued',
    "revision" CHAR(64) NOT NULL,
    "provider" VARCHAR(10),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease_token" UUID,
    "lease_until" TIMESTAMP(3),
    "error" VARCHAR(40),
    "result" JSONB,
    "saved_resume_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_workflow_steps_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "application_workflows_user_id_created_at_id_idx" ON "application_workflows"("user_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "application_workflows_source_resume_id_idx" ON "application_workflows"("source_resume_id");

-- CreateIndex
CREATE INDEX "application_workflows_resume_id_idx" ON "application_workflows"("resume_id");

-- CreateIndex
CREATE UNIQUE INDEX "application_workflows_user_id_request_id_key" ON "application_workflows"("user_id", "request_id");

-- CreateIndex
CREATE INDEX "application_workflow_steps_state_available_at_idx" ON "application_workflow_steps"("state", "available_at");

-- CreateIndex
CREATE INDEX "application_workflow_steps_state_lease_until_idx" ON "application_workflow_steps"("state", "lease_until");

-- CreateIndex
CREATE UNIQUE INDEX "application_workflow_steps_workflow_id_kind_revision_key" ON "application_workflow_steps"("workflow_id", "kind", "revision");

-- AddForeignKey
ALTER TABLE "application_workflows" ADD CONSTRAINT "application_workflows_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_workflows" ADD CONSTRAINT "application_workflows_source_resume_id_fkey" FOREIGN KEY ("source_resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_workflows" ADD CONSTRAINT "application_workflows_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_workflow_steps" ADD CONSTRAINT "application_workflow_steps_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "application_workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;
