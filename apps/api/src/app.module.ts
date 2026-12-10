import { Module } from "@nestjs/common";
import { AccountsModule } from "./accounts/accounts.module.js";
import { ProfilesModule } from "./profiles/profiles.module.js";
import { EnvironmentModule } from "./config/environment.js";
import { HealthModule } from "./health/health.module.js";

@Module({
  imports: [EnvironmentModule, HealthModule, AccountsModule, ProfilesModule],
})
export class AppModule {}
