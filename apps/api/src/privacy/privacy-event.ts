import type { Prisma } from "../generated/prisma/client.js";

export const privacyPolicy = "2026-12-17.1";
type Action = "share_created" | "share_revoked" | "resume_deleted" | "account_deleted" |
  `consent_${"fake" | "gemini"}_${"resume" | "coach" | "tailoring" | "cover_letter" | "interview" | "mock_feedback" | "career" | "editorial" | "job"}`;

export async function recordPrivacyEvent(db: Prisma.TransactionClient, userId: string | null, action: Action) {
  await db.privacyEvent.create({ data: { userId, action, policy: privacyPolicy } });
}
