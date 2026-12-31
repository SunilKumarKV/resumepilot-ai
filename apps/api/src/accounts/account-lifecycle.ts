import { productionBillingVisibility } from "../billing/production-billing.js";
import { productionApplicationVisibility, productionLiveJobVisibility, productionReportVisibility } from "../jobs/production-visibility.js";
import { lockPlatformAdmins, preventLastAdminRemoval } from "./platform-access.js";
import { recordPrivacyEvent } from "../privacy/privacy-event.js";
import { BadRequestException, ConflictException, Inject, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { DatabaseService } from "../database/database.module.js";
import { API_ENVIRONMENT, type Environment } from "../config/environment.js";
import { Prisma } from "../generated/prisma/client.js";
import { ACCOUNT_MAIL, type AccountMail } from "./mail.js";
import { privateAccountWrite } from "./private-write.js";
import { hashPassword, verifyPassword } from "./password.js";

type Purpose = "reset" | "verify" | "changeEmail";
const digestOf = (token: string) => createHash("sha256").update(token).digest("hex");
const invalidLink = () => new BadRequestException("This link is invalid or expired. Request a new link.");

@Injectable()
export class AccountLifecycle {
  private readonly logger = new Logger(AccountLifecycle.name);
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly env: Environment,
    @Inject(ACCOUNT_MAIL) private readonly mail: AccountMail,
  ) {}

  requestReset(email: string) {
    this.background(async () => {
      const user = await this.db.user.findUnique({ where: { email }, select: { id: true } });
      if (user) await this.issue(user.id, email, "reset");
    });
  }

  sendVerification(id: string, email: string) {
    this.background(() => this.issue(id, email, "verify"));
  }

  private background(operation: () => Promise<void>) {
    void operation().catch(() => this.logger.warn("Account email could not be delivered."));
  }

  private async issue(userId: string, email: string, purpose: Purpose, change?: { target: string; passwordHash: string }) {
    const raw = randomBytes(32).toString("base64url");
    const ttl = purpose === "reset" ? 30 * 60_000 : 24 * 60 * 60_000;
    const created = await this.db.$transaction(async (tx) => {
      // Serialize with credential changes so links bind to the email in use.
      const users = await tx.$queryRaw<{ email: string; verified: boolean; passwordHash: string }[]>`
        SELECT email, email_verified_at IS NOT NULL AS verified, password_hash AS "passwordHash"
        FROM users WHERE id = ${userId}::uuid FOR UPDATE
      `;
      if (!users[0] || users[0].email !== email || (purpose === "verify" && users[0].verified) ||
          (change && users[0].passwordHash !== change.passwordHash)) return false;
      await tx.accountToken.deleteMany({ where: { userId, purpose } });
      await tx.accountToken.create({ data: { digest: digestOf(raw), userId, purpose, targetEmail: change?.target, expiresAt: new Date(Date.now() + ttl) } });
      return true;
    });
    if (!created) return;
    const url = new URL(purpose === "reset" ? "/reset-password" : "/verify-email", this.env.WEB_ORIGIN);
    url.hash = new URLSearchParams({ token: raw }).toString();
    await this.mail.send({
      to: change?.target ?? email, subject: purpose === "reset" ? "Reset your ResumePilot password" : "Verify your ResumePilot email",
      text: purpose === "reset" ? `Reset your password within 30 minutes: ${url.href}` : `Verify your email within 24 hours: ${url.href}`,
    });
  }

  async redeem(raw: string, purpose: "reset" | "verify", password?: string) {
    const digest = digestOf(raw);
    const record = await this.db.accountToken.findUnique({ where: { digest }, select: { userId: true, purpose: true, expiresAt: true, targetEmail: true } });
    if (!record || (record.purpose !== purpose && !(purpose === "verify" && record.purpose === "changeEmail")) || record.expiresAt <= new Date()) throw invalidLink();
    const passwordHash = password === undefined ? undefined : await hashPassword(password);
    await privateAccountWrite(() => this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE id = ${record.userId}::uuid FOR UPDATE`;
      if (!locked.length) throw invalidLink();
      const claimed = await tx.accountToken.deleteMany({ where: { digest, purpose: record.purpose, expiresAt: { gt: new Date() } } });
      if (!claimed.count) throw invalidLink();
      if (purpose === "verify") {
        try {
          await tx.user.update({ where: { id: record.userId }, data: {
            emailVerifiedAt: new Date(), ...(record.targetEmail ? { email: record.targetEmail } : {}),
          } });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw invalidLink();
          throw error;
        }
        await tx.accountNotice.create({ data: { userId: record.userId, kind: record.targetEmail ? "email_changed" : "email_verified" } });
        if (record.targetEmail) await tx.accountToken.deleteMany({ where: { userId: record.userId } });
      } else {
        await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
        await tx.accountNotice.create({ data: { userId: record.userId, kind: "password_reset" } });
        await tx.session.deleteMany({ where: { userId: record.userId } });
        await tx.accountToken.deleteMany({ where: { userId: record.userId } });
      }
    }));
  }

  async change(id: string, currentPassword: string, changes: { email: string } | { password: string }) {
    const current = await this.db.user.findUnique({ where: { id }, select: { passwordHash: true, email: true } });
    if (!current || !await verifyPassword(currentPassword, current.passwordHash)) throw new UnauthorizedException("Current password is incorrect.");
    if ("email" in changes) {
      this.background(() => this.issue(id, current.email, "changeEmail", { target: changes.email, passwordHash: current.passwordHash }));
      return;
    }
    const passwordHash = await hashPassword(changes.password);
    await privateAccountWrite(() => this.db.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({ where: { id, passwordHash: current.passwordHash }, data: { passwordHash } });
      if (!updated.count) throw new ConflictException("Account changed. Try again.");
      await tx.accountToken.deleteMany({ where: { userId: id } });
      await tx.session.deleteMany({ where: { userId: id } });
      await tx.accountNotice.create({ data: { userId: id, kind: "password_changed" } });
    }));
  }

  async remove(id: string, password: string) {
    const current = await this.db.user.findUnique({ where: { id }, select: { passwordHash: true, email: true } });
    if (!current || !await verifyPassword(password, current.passwordHash)) throw new UnauthorizedException("Current password is incorrect.");
    await privateAccountWrite(() => this.db.$transaction(async (tx) => {
      await lockPlatformAdmins(tx);
      await preventLastAdminRemoval(tx, id);
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
      if (await tx.billingSubscription.findFirst({
        where: { userId: id, slot: true, state: { notIn: ["cancelled", "expired"] } }, select: { id: true },
      })) throw new ConflictException("Cancel the subscription or resolve the pending checkout before deleting your account.");
      const result = await tx.user.deleteMany({ where: { id, passwordHash: current.passwordHash, email: current.email } });
      if (!result.count) throw new ConflictException("Account changed. Try again.");
      await tx.placementInvitation.deleteMany({ where: { email: current.email } });
      await recordPrivacyEvent(tx, null, "account_deleted");
    }));
  }

  async export(id: string) {
    const production = process.env.NODE_ENV === "production";
    return this.db.user.findUniqueOrThrow({
      where: { id },
      select: {
        email: true, emailVerifiedAt: true, createdAt: true, profile: true,
        billingSubscriptions: {
          where: productionBillingVisibility(production),
          select: { payments: {
            where: production ? { NOT: { invoice: { is: { sandbox: true } } } } : {},
            select: {
              state: true, amount: true, currency: true, occurredAt: true,
              invoice: { select: {
                amount: true, currency: true, periodStart: true, periodEnd: true, issuedAt: true, sandbox: true,
              } },
            },
          } },
        },
        resumes: { select: { id: true, fileName: true, fileSize: true, format: true, createdAt: true, archivedAt: true, sourceResumeId: true, tailoring: true, editorDraft: true, editorSnapshot: true, builderDraft: true,
          analysis: { select: { extraction: true, edits: true, extractedAt: true, editedAt: true } } } },
        careerGoals: true, careerThreads: { include: { messages: true } }, coverLetters: true,
        mockInterviews: { omit: { evaluationLease: true } },
        accountNotices: { where: { OR: [{ applicationId: null }, { application: productionApplicationVisibility() }] } },
        emailJobAlerts: true,
        savedAnalyses: { where: await productionReportVisibility(this.db), omit: { comparisonToken: true, requestId: true } },
        applications: { where: productionApplicationVisibility(), include: { events: true } },
        jobs: { where: production ? { practice: false } : {} },
        savedJobSearches: true,
        jobNotifications: { where: { job: productionLiveJobVisibility() } },
      },
    });
  }
}
