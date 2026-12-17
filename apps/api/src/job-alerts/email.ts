import type { PrismaClient } from "../generated/prisma/client.js";
import type { AccountMail } from "../accounts/mail.js";
import { visibleJobAlerts } from "./visible-alerts.js";

export async function deliverJobAlertEmails(db: PrismaClient, mail: AccountMail, origin: string, now = new Date()) {
  const users = await db.user.findMany({
    where: { emailJobAlerts: true, emailVerifiedAt: { not: null }, jobNotifications: { some: { emailedAt: null } } },
    select: { id: true }, orderBy: { id: "asc" },
  });
  let errors = 0;
  for (const { id } of users) {
    const claimed = await db.$transaction(async (tx) => {
      const user = await tx.user.findFirst({ where: { id, emailJobAlerts: true, emailVerifiedAt: { not: null } }, select: { email: true } });
      if (!user) return null;
      const pending = (await visibleJobAlerts(tx, id, now)).filter(({ emailedAt }) => !emailedAt);
      const rows = await tx.jobNotification.updateManyAndReturn({
        where: { id: { in: pending.map(({ id }) => id) }, userId: id, emailedAt: null },
        data: { emailedAt: now }, select: { id: true },
      });
      return rows.length ? { ...user, ids: rows.map(({ id }) => id) } : null;
    });
    if (!claimed) continue;
    try {
      const stillEnabled = await db.user.count({ where: { id, email: claimed.email, emailJobAlerts: true, emailVerifiedAt: { not: null } } });
      if (stillEnabled) {
        await mail.send({ to: claimed.email, subject: "New ResumePilot job alerts", text: `Read your new job alerts: ${new URL("/notifications", origin).href}` });
        continue;
      }
    } catch {
      errors++;
    }
    await db.jobNotification.updateMany({ where: { id: { in: claimed.ids }, emailedAt: now }, data: { emailedAt: null } });
  }
  return errors;
}
