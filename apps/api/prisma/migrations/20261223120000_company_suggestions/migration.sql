CREATE TYPE "CompanySuggestionStatus" AS ENUM ('pending', 'approved', 'rejected');
CREATE TABLE "company_suggestions" (
  "id" UUID PRIMARY KEY,
  "url" VARCHAR(2048) NOT NULL,
  "host" VARCHAR(253) NOT NULL UNIQUE,
  "display_name" VARCHAR(120) NOT NULL,
  "submitted_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "status" "CompanySuggestionStatus" NOT NULL DEFAULT 'pending',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "company_suggestions_status_created_at_idx" ON "company_suggestions"("status", "created_at");
