import {
  Controller,
  Get,
  Inject,
  Module,
  ServiceUnavailableException,
} from "@nestjs/common";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";

@Controller()
class HealthController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get("health")
  health() {
    return { status: "ok" };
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
  imports: [DatabaseModule],
  controllers: [HealthController],
})
export class HealthModule {}
