import { productionApplicationVisibility } from "../jobs/production-visibility.js";
import {
  Controller, ForbiddenException, Get, Header, HttpCode, Inject, Module, NotFoundException, Patch, Post, Req, Body, Param, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { visibleJobAlerts } from "./visible-alerts.js";

const noticeText: Record<string, string> = {
  password_reset: "Your password was reset",
  password_changed: "Your password was changed",
  email_verified: "Your email was verified",
  email_changed: "Your email address was updated",
};
const visibleNotices = (userId: string, now = new Date()) => ({
  userId,
  OR: [
    { applicationId: null },
    { application: { is: { userId, ...productionApplicationVisibility(), stage: { not: "closed" as const }, outcome: null, interviewAt: { gt: now } } },
      user: { savedJobSearches: { some: { deadlineReminders: true } } } },
  ],
});
const noStore = Header("Cache-Control", "private, no-store");

@Controller("notifications")
@UseGuards(SessionGuard)
class InboxController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @noStore
  async list(@Req() { candidate }: SessionRequest) {
    const { id: userId } = candidate;
    return this.db.$transaction(async (tx) => {
      const [alerts, notices, preference] = await Promise.all([
        visibleJobAlerts(tx, userId),
        tx.accountNotice.findMany({ where: visibleNotices(userId), include: { application: { select: { jobTitle: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100 }),
        tx.user.findUniqueOrThrow({ where: { id: userId }, select: { emailJobAlerts: true, emailVerifiedAt: true } }),
      ]);
      const items = [
        ...alerts.map(({ id, kind, readAt, createdAt, job }) => ({
          id, readAt, createdAt, title: kind === "match" ? "New saved search match" : "Application deadline approaching",
          detail: job.title, href: `/placement/live/${job.id}`,
        })),
        ...notices.map(({ id, kind, readAt, createdAt, application }) => ({
          id, readAt, createdAt, title: application ? "Interview approaching" : noticeText[kind] ?? "Account notice",
          detail: application?.jobTitle ?? "", href: application ? "/applications" : "/settings",
        })),
      ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
      return { items, unread: items.filter(({ readAt }) => !readAt).length,
        emailEnabled: preference.emailJobAlerts, verified: Boolean(preference.emailVerifiedAt) };
    }, { isolationLevel: "RepeatableRead" });
  }

  @Patch("preferences")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async preference(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const { emailEnabled } = validate(z.strictObject({ emailEnabled: z.boolean() }), body);
    const updated = await this.db.user.updateMany({
      where: { id: candidate.id, ...(emailEnabled && { emailVerifiedAt: { not: null } }) },
      data: { emailJobAlerts: emailEnabled },
    });
    if (!updated.count) throw new ForbiddenException("Verify your email before enabling job alert emails.");
  }

  @Post("read-all")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async readAll(@Req() { candidate }: SessionRequest) {
    const userId = candidate.id;
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      const alerts = await visibleJobAlerts(tx, userId);
      await tx.jobNotification.updateMany({ where: { userId, id: { in: alerts.map(({ id }) => id) }, readAt: null }, data: { readAt: now } });
      await tx.accountNotice.updateMany({ where: { userId, readAt: null, OR: [{ applicationId: null }, { application: productionApplicationVisibility() }] }, data: { readAt: now } });
    });
  }

  @Post(":id/read")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async read(@Req() { candidate }: SessionRequest, @Param("id") id: string) {
    if (!z.uuid().safeParse(id).success) throw new NotFoundException("Notification not found.");
    const userId = candidate.id;
    await this.db.$transaction(async (tx) => {
      const notice = await tx.accountNotice.findFirst({ where: { id, ...visibleNotices(userId) }, select: { id: true, readAt: true } });
      if (notice) {
        if (!notice.readAt) await tx.accountNotice.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
        return;
      }
      const alert = (await visibleJobAlerts(tx, userId)).find((item) => item.id === id);
      if (!alert) throw new NotFoundException("Notification not found.");
      if (!alert.readAt) await tx.jobNotification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    });
  }
}

@Module({ imports: [AccountsModule, DatabaseModule], controllers: [InboxController] })
export class InboxModule {}
