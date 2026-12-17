-- CreateTable
CREATE TABLE "resume_shares" (
    "id" UUID NOT NULL,
    "resume_id" UUID NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "download" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "resume_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "privacy_events" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action" VARCHAR(60) NOT NULL,
    "policy" VARCHAR(24) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "privacy_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "resume_shares_digest_key" ON "resume_shares"("digest");

-- CreateIndex
CREATE INDEX "resume_shares_resume_id_expires_at_idx" ON "resume_shares"("resume_id", "expires_at");

-- CreateIndex
CREATE INDEX "privacy_events_user_id_created_at_idx" ON "privacy_events"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "privacy_events_created_at_idx" ON "privacy_events"("created_at");

-- AddForeignKey
ALTER TABLE "resume_shares" ADD CONSTRAINT "resume_shares_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "privacy_events" ADD CONSTRAINT "privacy_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
