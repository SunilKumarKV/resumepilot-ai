import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import { RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { AnalysisModule } from "../analysis/analysis.module.js";
import { AllowanceModule } from "../billing/allowance.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { Workflows } from "./workflows.js";

const noStore = Header("Cache-Control", "private, no-store");

@Controller("workflows")
@UseGuards(SessionGuard)
class WorkflowsController {
  constructor(@Inject(Workflows) private readonly workflows: Workflows) {}

  @Get()
  @noStore
  list(@Req() { candidate }: SessionRequest) { return this.workflows.list(candidate.id); }

  @Post()
  @noStore
  @UseGuards(OriginGuard)
  open(@Req() { candidate }: SessionRequest, @Body() body: unknown) { return this.workflows.open(candidate.id, body); }

  @Get(":id")
  @noStore
  view(@Req() { candidate }: SessionRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.workflows.view(candidate.id, id);
  }

  @Post(":id/review")
  @noStore
  @UseGuards(OriginGuard)
  review(@Req() { candidate }: SessionRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.workflows.refresh(candidate.id, id, body);
  }

  @Post(":id/steps/:kind/approve")
  @RateLimit("ai")
  @HttpCode(202)
  @noStore
  @UseGuards(OriginGuard)
  approve(@Req() { candidate }: SessionRequest, @Param("id", ParseUUIDPipe) id: string, @Param("kind") kind: string, @Body() body: unknown) {
    return this.workflows.approve(candidate.id, id, kind, body);
  }

  @Post(":id/steps/:kind/skip")
  @HttpCode(204)
  @noStore
  @UseGuards(OriginGuard)
  skip(@Req() { candidate }: SessionRequest, @Param("id", ParseUUIDPipe) id: string, @Param("kind") kind: string) {
    return this.workflows.skip(candidate.id, id, kind);
  }

  @Post(":id/steps/:stepId/apply")
  @noStore
  @UseGuards(OriginGuard)
  apply(@Req() { candidate }: SessionRequest, @Param("id", ParseUUIDPipe) id: string,
    @Param("stepId", ParseUUIDPipe) stepId: string, @Body() body: unknown) {
    return this.workflows.apply(candidate.id, id, stepId, body);
  }

  @Post(":id/cancel")
  @HttpCode(204)
  @noStore
  @UseGuards(OriginGuard)
  cancel(@Req() { candidate }: SessionRequest, @Param("id", ParseUUIDPipe) id: string) { return this.workflows.cancel(candidate.id, id); }

  @Delete(":id")
  @HttpCode(204)
  @noStore
  @UseGuards(OriginGuard)
  remove(@Req() { candidate }: SessionRequest, @Param("id", ParseUUIDPipe) id: string) { return this.workflows.remove(candidate.id, id); }
}

@Module({ imports: [AccountsModule, AnalysisModule, AllowanceModule, DatabaseModule],
  controllers: [WorkflowsController], providers: [Workflows], exports: [Workflows] })
export class WorkflowsModule {}
