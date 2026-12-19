import "reflect-metadata";
import { setTimeout as delay } from "node:timers/promises";
import { NestFactory } from "@nestjs/core";
import { Billing } from "../billing/billing.service.js";
import { Workflows } from "../workflows/workflows.js";
import { JobIndex } from "../semantic/job-index.js";
import { AppModule } from "../app.module.js";
import { TrackedExtraction } from "./tracked-extraction.js";
import { AnalysisJobs } from "./analysis-jobs.js";

const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error", "warn"] });
const worker = app.get(AnalysisJobs);
const billing = app.get(Billing);
const workflows = app.get(Workflows);
const index = app.get(JobIndex);
const stopping = new AbortController();
process.once("SIGTERM", () => stopping.abort());
process.once("SIGINT", () => stopping.abort());

console.log("Resume analysis worker started.");
let nextCleanup = 0;
try {
  while (!stopping.signal.aborted) {
    try {
      if (Date.now() >= nextCleanup) {
        await worker.cleanup();
        nextCleanup = Date.now() + 60_000;
      }
      const reconciled = await billing.processOne();
      const analyzed = await worker.processOne();
      if (await workflows.processOne() || analyzed || reconciled) continue;
      await index.tick();
    } catch {
      console.warn("Analysis worker iteration failed. Check database connectivity and migrations.");
    }
    await delay(1000, undefined, { signal: stopping.signal }).catch(() => undefined);
  }
} finally {
  await app.get(TrackedExtraction).flush();
  await app.close();
}
