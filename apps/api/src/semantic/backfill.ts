import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module.js";
import { JobIndex } from "./job-index.js";

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
try {
  const index = app.get(JobIndex);
  if (!await index.available()) {
    console.error("Job indexing is unavailable. Configure the embedding provider and run db:vector.");
    process.exitCode = 1;
  } else {
    const queued = await index.enqueue(1000);
    let processed = 0;
    if (process.argv.includes("--drain")) {
      while (processed < 1000 && await index.processOne()) processed++;
    }
    console.log(JSON.stringify({ queued, processed }));
  }
} finally { await app.close(); }
