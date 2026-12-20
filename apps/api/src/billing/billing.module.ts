import { Body, Controller, Get, Header, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Query, Req,
  SetMetadata, UseGuards, type RawBodyRequest } from "@nestjs/common";
import type { IncomingMessage } from "node:http";
import { AccountsModule } from "../accounts/accounts.module.js";
import { RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { PlatformAdminGuard } from "../admin/admin.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { AllowanceModule } from "./allowance.module.js";
import { InvoiceController } from "./invoice.controller.js";
import { Billing } from "./billing.service.js";

const privateResponse = Header("Cache-Control", "private, no-store");

@Controller("billing")
@UseGuards(SessionGuard)
class BillingController {
  constructor(@Inject(Billing) private readonly billing: Billing) {}

  @Get()
  @privateResponse
  status(@Req() request: SessionRequest) { return this.billing.status(request.candidate.id); }

  @Post("checkout")
  @RateLimit("account")
  @UseGuards(OriginGuard)
  @privateResponse
  checkout(@Req() request: SessionRequest, @Body() body: unknown) {
    return this.billing.checkout(request.candidate.id, body);
  }

  @Post(":id/cancel")
  @RateLimit("account")
  @UseGuards(OriginGuard)
  @privateResponse
  cancel(@Req() request: SessionRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.billing.cancel(request.candidate.id, id);
  }
}

@Controller("billing/webhooks")
class BillingWebhookController {
  constructor(@Inject(Billing) private readonly billing: Billing) {}

  @Post(":provider")
  @HttpCode(204)
  receive(@Param("provider") provider: string, @Req() request: RawBodyRequest<IncomingMessage>) {
    return this.billing.receive(provider, request.rawBody, request.headers);
  }
}

@Controller("admin/subscriptions")
@UseGuards(SessionGuard, PlatformAdminGuard)
@SetMetadata("platformAdminOnly", true)
class AdminBillingController {
  constructor(@Inject(Billing) private readonly billing: Billing) {}

  @Get()
  @privateResponse
  list(@Query() query: unknown) { return this.billing.adminList(query); }

  @Post("events/:provider/:reference/retry")
  @HttpCode(204)
  @UseGuards(OriginGuard)
  @privateResponse
  retry(@Req() request: SessionRequest, @Param("provider") provider: string, @Param("reference") reference: string) {
    return this.billing.retry(request.candidate.id, provider, reference);
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule, AllowanceModule],
  controllers: [BillingController, BillingWebhookController, AdminBillingController, InvoiceController],
  providers: [Billing, PlatformAdminGuard],
  exports: [Billing],
})
export class BillingModule {}
