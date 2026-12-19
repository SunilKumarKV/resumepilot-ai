import type { Prisma } from "../generated/prisma/client.js";

export const privacyPolicy = "2026-12-17.1";
export const resumeFallbackPolicy = "2026-12-19.1";
type Action = "share_created" | "share_revoked" | "resume_deleted" | "account_deleted" |
  `consent_${"fake" | "gemini"}_${"resume" | "resume_fallback" | "semantic_relevance" | "coach" | "tailoring" | "cover_letter" | "interview" | "mock_feedback" | "career" | "editorial" | "job"}`;

export async function recordPrivacyEvent(db: Prisma.TransactionClient, userId: string | null, action: Action, policy = privacyPolicy) {
  await db.privacyEvent.create({ data: { userId, action, policy } });
}
