import {
  Body, Controller, Get, Header, HttpCode, Inject,
  Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards, applyDecorators, SetMetadata,
} from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import { RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { DatabaseModule } from "../database/database.module.js";
import { Operations } from "./operations.js";
import { RequestMetrics } from "./request-metrics.js";

import { PlatformAdminGuard } from "./platform-admin.guard.js";
import { AdminCompanySuggestionsController } from "../jobs/company-suggestions.js";
import { JobSyncController } from "./job-sync.controller.js";
import { JobSourceCompaniesController } from "./job-source-companies.js";
export { PlatformAdminGuard } from "./platform-admin.guard.js";

const privateRoute = () => applyDecorators(Header("Cache-Control", "private, no-store"));
const adminOnly = "platformAdminOnly";

@Controller("admin")
@UseGuards(SessionGuard, PlatformAdminGuard)
@SetMetadata(adminOnly, true)
class AdminController {
  constructor(@Inject(Operations) private readonly operations: Operations) {}

  @Get("access")
  @privateRoute()
  access() { return { platformAdmin: true }; }

  @Get("accounts")
  @privateRoute()
  accounts(@Query() query: unknown) { return this.operations.accounts(query); }

  @Patch("accounts/:id")
  @privateRoute()
  @UseGuards(OriginGuard)
  status(@Req() request: SessionRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.operations.accountStatus(request.candidate.id, id, body);
  }

  @Get("metrics")
  @privateRoute()
  metrics(@Query() query: unknown) { return this.operations.metrics(query); }

  @Get("health")
  @privateRoute()
  health() { return this.operations.health(); }

  @Get("feedback")
  @privateRoute()
  feedback(@Query() query: unknown) { return this.operations.feedback(query); }

  @Patch("feedback/:id")
  @HttpCode(204)
  @privateRoute()
  @UseGuards(OriginGuard)
  feedbackStatus(@Req() request: SessionRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.operations.feedbackStatus(request.candidate.id, id, body);
  }

  @Get("configuration")
  @privateRoute()
  configuration() { return this.operations.configuration(); }

  @Patch("flags/:key")
  @HttpCode(204)
  @privateRoute()
  @UseGuards(OriginGuard)
  flag(@Req() request: SessionRequest, @Param("key") key: string, @Body() body: unknown) {
    return this.operations.setFlag(request.candidate.id, key, body);
  }

  @Get("audit")
  @privateRoute()
  audit(@Query() query: unknown) { return this.operations.audit(query); }
}

@Controller("feedback")
class FeedbackController {
  constructor(@Inject(Operations) private readonly operations: Operations) {}

  @Post()
  @HttpCode(204)
  @privateRoute()
  @RateLimit("feedback")
  @UseGuards(SessionGuard, OriginGuard)
  submit(@Req() request: SessionRequest, @Body() body: unknown) {
    return this.operations.submitFeedback(request.candidate.id, body);
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [AdminController, FeedbackController, JobSourceCompaniesController, AdminCompanySuggestionsController, JobSyncController],
  providers: [Operations, PlatformAdminGuard, RequestMetrics],
  exports: [RequestMetrics],
})
export class AdminModule {}
