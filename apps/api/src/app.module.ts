import { Module } from "@nestjs/common";
import { AnalysisModule } from "./analysis/analysis.module.js";
import { AccountsModule } from "./accounts/accounts.module.js";
import { ProfilesModule } from "./profiles/profiles.module.js";
import { EnvironmentModule } from "./config/environment.js";
import { HealthModule } from "./health/health.module.js";
import { JobsModule } from "./jobs/jobs.module.js";

import { ResumesModule } from "./resumes/resumes.module.js";

@Module({
  imports: [EnvironmentModule, HealthModule, AccountsModule, ProfilesModule, ResumesModule, AnalysisModule, JobsModule],
})
export class AppModule {}
