import {
  Controller,
  Get,
  Header,
  Inject,
  Module,
  ServiceUnavailableException,
} from "@nestjs/common";
import { analysisWorkerHealth } from "../analysis/worker-health.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";

import { API_ENVIRONMENT, EnvironmentModule, type Environment } from "../config/environment.js";

@Controller()
class HealthController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly env: Environment) {}

  @Get("health")
  health() {
    return { status: "ok", ai: { configured: this.env.AI_PROVIDER === "gemini" && Boolean(this.env.GEMINI_API_KEY) } };
  }

  @Get("ready/worker")
  @Header("Cache-Control", "no-store")
  async workerReady() {
    try {
      if ((await analysisWorkerHealth(this.database)).status === "ready") return { status: "ready" };
    } catch { /* Keep probe errors and database details private. */ }
    throw new ServiceUnavailableException({ status: "unavailable" });
  }

  @Get("ready")
  async ready() {
    try {
      await this.database.checkReadiness();
      return { status: "ready" };
    } catch {
      throw new ServiceUnavailableException({ status: "unavailable" });
    }
  }
}

@Module({
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [HealthController],
})
export class HealthModule {}
