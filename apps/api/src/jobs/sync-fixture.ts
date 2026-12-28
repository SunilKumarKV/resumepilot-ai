import { syntheticJobSource } from "./job-source-kind.js";
import { readFile } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import type { SourceBatch } from "./source-adapter.js";
import { syncJobSource } from "./sync-source.js";

const [file] = process.argv.slice(2);
if ((process.env.NODE_ENV === "production" && process.env.ALLOW_FIXTURES_IN_PRODUCTION !== "true") || process.env.JOB_SOURCE_FIXTURES !== "true" || !file || !process.env.DATABASE_URL) {
  console.error("Fixture ingestion needs JOB_SOURCE_FIXTURES=true, a fixture file, and an authorized fixture environment. Production mode requires ALLOW_FIXTURES_IN_PRODUCTION=true.");
  process.exitCode = 1;
} else {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const pages = JSON.parse(await readFile(file, "utf8")) as SourceBatch[];
    const result = await syncJobSource(db, {
      source: syntheticJobSource,
      async check(_signal, cursor) {
        const page = pages[Number(cursor ?? 0)];
        if (!page) throw new Error("Fixture page unavailable");
        return page;
      },
    });
    console.log(JSON.stringify(result));
    if (result.outcome !== "complete") process.exitCode = 1;
  } catch {
    console.error("Fixture ingestion failed. Check the fixture and database migrations.");
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
