-- CreateEnum
CREATE TYPE "FeedbackState" AS ENUM ('open', 'inReview', 'resolved');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "platform_admin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "suspended_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "candidate_feedback" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "content" VARCHAR(2000) NOT NULL,
    "state" "FeedbackState" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "candidate_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operations_audit" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(40) NOT NULL,
    "target" VARCHAR(80) NOT NULL,
    "detail" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operations_audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operations_flags" (
    "key" VARCHAR(40) NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operations_flags_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "api_request_hours" (
    "hour" TIMESTAMP(3) NOT NULL,
    "requests" BIGINT NOT NULL DEFAULT 0,
    "client_errors" BIGINT NOT NULL DEFAULT 0,
    "server_errors" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "api_request_hours_pkey" PRIMARY KEY ("hour")
);

-- CreateTable
CREATE TABLE "ai_evaluation_runs" (
    "id" UUID NOT NULL,
    "task" VARCHAR(40) NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "prompt_version" VARCHAR(50) NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "successful_fixtures" INTEGER NOT NULL,
    "total_fixtures" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_evaluation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "candidate_feedback_state_created_at_id_idx" ON "candidate_feedback"("state", "created_at", "id");

-- CreateIndex
CREATE INDEX "operations_audit_created_at_id_idx" ON "operations_audit"("created_at", "id");

-- CreateIndex
CREATE INDEX "ai_evaluation_runs_task_created_at_id_idx" ON "ai_evaluation_runs"("task", "created_at", "id");

-- AddForeignKey
ALTER TABLE "candidate_feedback" ADD CONSTRAINT "candidate_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
