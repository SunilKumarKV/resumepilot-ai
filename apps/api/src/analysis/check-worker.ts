import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { sendMonitoring } from "../error-monitor.js";
import { analysisWorkerHealth } from "./worker-health.js";

if (process.env.ANALYSIS_WORKER_MONITOR_ENABLED !== "true") {
  console.log(JSON.stringify({ event: "analysis_worker_check", outcome: "skipped" }));
} else {
  let db: PrismaClient | undefined;
  try {
    if (!process.env.DATABASE_URL) throw new Error("Missing database URL");
    db = new PrismaClient({ adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2_000, query_timeout: 2_000,
    }) });
    const health = await analysisWorkerHealth(db);
    const event = { service: "resumepilot-api", event: "analysis_worker_check", ...health };
    console.log(JSON.stringify(event));
    if (health.status !== "ready" || health.recentFailures) {
      await sendMonitoring(event);
      process.exitCode = 1;
    }
  } catch {
    const event = { service: "resumepilot-api", event: "analysis_worker_check", status: "unavailable", issues: ["probe_failed"] };
    console.error(JSON.stringify(event));
    await sendMonitoring(event);
    process.exitCode = 1;
  } finally {
    await db?.$disconnect().catch(() => undefined);
  }
}
