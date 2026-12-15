import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { runJobAlerts } from "./worker.js";

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL before running the job-alert worker.");
  process.exitCode = 1;
} else {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000, query_timeout: 2000 }) });
  try {
    const { digests, deadlines, errors } = await runJobAlerts(db);
    console.log(`Job alerts: ${digests} new matches, ${deadlines} deadline reminders, ${errors} failed checks.`);
    if (errors) process.exitCode = 1;
  } catch {
    console.error("Job alerts could not run. Check database connectivity and migrations.");
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
