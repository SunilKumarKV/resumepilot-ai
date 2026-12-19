CREATE TABLE "career_threads" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "role" VARCHAR(120) NOT NULL,
  "turns" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "career_threads_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "career_threads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);
CREATE INDEX "career_threads_user_id_created_at_id_idx" ON "career_threads"("user_id", "created_at", "id");
CREATE TABLE "career_thread_messages" (
  "thread_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "speaker" VARCHAR(12) NOT NULL,
  "content" TEXT NOT NULL,
  CONSTRAINT "career_thread_messages_pkey" PRIMARY KEY ("thread_id", "position"),
  CONSTRAINT "career_thread_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "career_threads"("id") ON DELETE CASCADE
);
