import { Inject, Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import { DatabaseService } from "../database/database.module.js";

type Counts = { requests: number; clientErrors: number; serverErrors: number };

@Injectable()
export class RequestMetrics implements OnModuleDestroy {
  private readonly pending = new Map<number, Counts>();
  private readonly logger = new Logger(RequestMetrics.name);
  private readonly timer = setInterval(() => void this.flush(), 5_000).unref();
  private flushing?: Promise<void>;

  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  observe(response: ServerResponse) {
    response.once("finish", () => {
      const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
      const bucket = this.pending.get(hour) ?? { requests: 0, clientErrors: 0, serverErrors: 0 };
      bucket.requests++;
      if (response.statusCode >= 500) bucket.serverErrors++;
      else if (response.statusCode >= 400) bucket.clientErrors++;
      this.pending.set(hour, bucket);
    });
  }

  async flush() {
    if (this.flushing) return this.flushing;
    const batches = [...this.pending];
    this.pending.clear();
    this.flushing = (async () => {
      for (const [time, counts] of batches) {
        try {
          const hour = new Date(time);
          await this.db.apiRequestHour.upsert({
            where: { hour }, create: { hour, ...counts },
            update: {
              requests: { increment: counts.requests },
              clientErrors: { increment: counts.clientErrors },
              serverErrors: { increment: counts.serverErrors },
            },
          });
        } catch {
          // Dropping a failed batch avoids double-counting after an uncertain database commit.
          this.logger.warn("Could not persist aggregate API request metrics.");
        }
      }
    })();
    try { await this.flushing; } finally { this.flushing = undefined; }
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.flush();
    await this.flush();
  }
}
