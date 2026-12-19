import "reflect-metadata";
import { PrismaPg } from "@prisma/adapter-pg";
import { email } from "../accounts/validation.js";
import { lockPlatformAdmins } from "../accounts/platform-access.js";
import { PrismaClient } from "../generated/prisma/client.js";

const address = email.safeParse(process.argv[2]);
if (process.argv.length !== 3 || !address.success || !process.env.DATABASE_URL) {
  console.error("Supply DATABASE_URL and run admin:provision <existing-account-email>.");
  process.exitCode = 1;
} else {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const granted = await db.$transaction(async (tx) => {
      await lockPlatformAdmins(tx);
      const user = await tx.user.findUnique({ where: { email: address.data },
        select: { id: true, platformAdmin: true, suspendedAt: true } });
      if (!user || user.suspendedAt) return false;
      if (user.platformAdmin) return true;
      await tx.user.update({ where: { id: user.id }, data: { platformAdmin: true } });
      await tx.operationsAudit.create({ data: {
        action: "platform_admin_provisioned", target: user.id, detail: { source: "operator_cli" },
      } });
      return true;
    });
    if (granted) console.log("Platform administrator provisioned.");
    else {
      console.error("An active account is required.");
      process.exitCode = 1;
    }
  } catch {
    console.error("Could not provision the platform administrator. Check the database and retry.");
    process.exitCode = 1;
  } finally { await db.$disconnect(); }
}
