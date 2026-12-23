CREATE TABLE "job_source_companies" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "last_sync_status" VARCHAR(32),
    "last_sync_at" TIMESTAMP(3),
    "created_by" UUID NOT NULL,
    "notes" VARCHAR(500) NOT NULL DEFAULT '',
    CONSTRAINT "job_source_companies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "job_source_companies_provider_slug_key" ON "job_source_companies"("provider", "slug");
