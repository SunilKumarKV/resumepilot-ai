-- CreateTable
CREATE TABLE "career_goals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" VARCHAR(120) NOT NULL,
    "job" JSONB,
    "target_date" DATE,
    "weekly_minutes" INTEGER NOT NULL,
    "milestones" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "career_goals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "career_goals_user_id_archived_at_updated_at_id_idx" ON "career_goals"("user_id", "archived_at", "updated_at", "id");

-- AddForeignKey
ALTER TABLE "career_goals" ADD CONSTRAINT "career_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
