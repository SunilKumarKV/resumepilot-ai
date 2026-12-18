import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module.js";
import { DatabaseService } from "../database/database.module.js";

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
try {
  const db = app.get(DatabaseService);
  const [jobs, attempts] = await Promise.all([
    db.resumeAnalysisJob.groupBy({ by: ["state", "reused"], _count: { _all: true }, orderBy: [{ state: "asc" }, { reused: "asc" }] }),
    db.$queryRaw<Array<Record<string, unknown>>>`
      SELECT task, provider, model, prompt_version AS "promptVersion", outcome,
        count(*)::int AS calls, count(*) FILTER (WHERE claim > 1)::int AS "retryCalls",
        count(*) FILTER (WHERE fallback)::int AS "fallbackCalls",
        count(*) FILTER (WHERE total_tokens IS NULL)::int AS "unknownUsageCalls",
        count(*) FILTER (WHERE estimated_usd IS NULL)::int AS "unknownCostCalls",
        sum(total_tokens)::text AS "knownTokenSubtotal",
        sum(estimated_usd)::text AS "knownUsdSubtotal",
        round(avg(duration_ms))::int AS "meanDurationMs",
        max(duration_ms) AS "maxDurationMs",
        sum(unsupported)::int AS "unsupportedEntries"
      FROM ai_provider_attempts
      GROUP BY task, provider, model, prompt_version, outcome
      ORDER BY task, provider, model, prompt_version, outcome`,
  ]);
  console.log(JSON.stringify({ window: "retained jobs", jobs, attempts }, null, 2));
} finally { await app.close(); }
