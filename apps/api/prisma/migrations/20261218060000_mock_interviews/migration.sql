-- CreateTable
CREATE TABLE "mock_interviews" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "resume_id" UUID NOT NULL,
    "role" VARCHAR(120) NOT NULL,
    "mode" VARCHAR(16) NOT NULL,
    "questions" JSONB NOT NULL,
    "answers" JSONB NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "feedback" JSONB,
    "evaluation_lease" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mock_interviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mock_interviews_user_id_updated_at_id_idx" ON "mock_interviews"("user_id", "updated_at", "id");

-- CreateIndex
CREATE INDEX "mock_interviews_resume_id_idx" ON "mock_interviews"("resume_id");

-- AddForeignKey
ALTER TABLE "mock_interviews" ADD CONSTRAINT "mock_interviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mock_interviews" ADD CONSTRAINT "mock_interviews_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
