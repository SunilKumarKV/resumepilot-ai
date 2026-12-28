import { createAccountMail } from "../accounts/mail.js";
import { loadEnvironment } from "../config/environment.js";
import { deliverJobAlertEmails } from "./email.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { runJobAlerts } from "./worker.js";

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL before running the job-alert worker.");
  process.exitCode = 1;
} else {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000, query_timeout: 2000 }) });
  try {
    const { digests, deadlines, interviews, errors } = await runJobAlerts(db);
    console.log(`Job alerts: ${digests} new matches, ${deadlines} deadline reminders, ${interviews} interview reminders, ${errors} failed checks.`);
    const env = loadEnvironment();
    const driver = env.MAIL_DRIVER ?? (env.NODE_ENV === "development" ? "console" : "disabled");
    const mailErrors = driver !== "disabled" && driver !== "off" ? await deliverJobAlertEmails(db, createAccountMail(env), env.WEB_ORIGIN) : 0;
    if (mailErrors) console.warn("Some job alert emails could not be delivered.");
    if (errors || mailErrors) process.exitCode = 1;
  } catch {
    console.error("Job alerts could not run. Check database connectivity and migrations.");
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
