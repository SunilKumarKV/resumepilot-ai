-- AlterEnum
ALTER TYPE "AccountTokenPurpose" ADD VALUE 'changeEmail';

-- AlterTable
ALTER TABLE "account_tokens" ADD COLUMN     "target_email" VARCHAR(254);
