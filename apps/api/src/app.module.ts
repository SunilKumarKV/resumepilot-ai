import { WorkflowsModule } from "./workflows/workflows.module.js";
import { BillingModule } from "./billing/billing.module.js";
import { AdminModule } from "./admin/admin.module.js";
import { SharesModule } from "./privacy/shares.module.js";
import { APP_FILTER } from "@nestjs/core";
import { ErrorMonitor } from "./error-monitor.js";
import { InboxModule } from "./job-alerts/inbox.module.js";
import { DocumentsModule } from "./documents/documents.module.js";
import { Module } from "@nestjs/common";
import { AnalysisModule } from "./analysis/analysis.module.js";
import { ApplicationsModule } from "./applications/applications.module.js";
import { AccountsModule } from "./accounts/accounts.module.js";
import { ProfilesModule } from "./profiles/profiles.module.js";
import { DashboardModule } from "./dashboard/dashboard.module.js";
import { EnvironmentModule } from "./config/environment.js";
import { HistoryModule } from "./history/history.module.js";
import { HealthModule } from "./health/health.module.js";
import { JobAlertsModule } from "./job-alerts/job-alerts.module.js";
import { JobsModule } from "./jobs/jobs.module.js";
import { PlacementModule } from "./placement/placement.module.js";
import { MatchingModule } from "./matching/matching.module.js";

import { OpenApiModule } from "./openapi/openapi.js";
import { ResumesModule } from "./resumes/resumes.module.js";

@Module({
  providers: [{ provide: APP_FILTER, useClass: ErrorMonitor }],
  imports: [WorkflowsModule, BillingModule, AdminModule, OpenApiModule, SharesModule, DocumentsModule, InboxModule, EnvironmentModule, HealthModule, AccountsModule, ProfilesModule, ResumesModule, AnalysisModule, JobsModule, MatchingModule, HistoryModule, ApplicationsModule, PlacementModule, DashboardModule, JobAlertsModule],
})
export class AppModule {}
