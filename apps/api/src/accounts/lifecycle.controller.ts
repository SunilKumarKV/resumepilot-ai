import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Patch, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import { z } from "zod";
import { DatabaseService } from "../database/database.module.js";
import { AttemptLimit, RateLimit } from "./attempt-limit.js";
import { AccountLifecycle } from "./account-lifecycle.js";
import { OriginGuard } from "./origin.guard.js";
import { SessionGuard, SessionService, type SessionRequest } from "./session.service.js";
import { displayName, email, loginSchema, registerSchema, validate } from "./validation.js";

const secret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const currentPassword = loginSchema.shape.password;
const newPassword = registerSchema.shape.password;
const noStore = Header("Cache-Control", "private, no-store");

@Controller("auth")
export class RecoveryController {
  constructor(@Inject(AccountLifecycle) private readonly lifecycle: AccountLifecycle,
    @Inject(AttemptLimit) private readonly attempts: AttemptLimit) {}

  @Post("request-reset")
  @RateLimit("requestReset")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async requestReset(@Body() body: unknown, @Res({ passthrough: true }) response: ServerResponse) {
    const data = validate(z.strictObject({ email }), body);
    await this.attempts.consume("requestReset", "account", data.email, response);
    this.lifecycle.requestReset(data.email);
  }

  @Post("reset")
  @RateLimit("reset")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async reset(@Body() body: unknown) {
    const data = validate(z.strictObject({ token: secret, password: newPassword }), body);
    await this.lifecycle.redeem(data.token, "reset", data.password);
  }

  @Post("verify")
  @RateLimit("verify")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async verify(@Body() body: unknown) {
    const data = validate(z.strictObject({ token: secret }), body);
    await this.lifecycle.redeem(data.token, "verify");
  }

  @Post("resend-verification")
  @RateLimit("resend")
  @UseGuards(SessionGuard, OriginGuard)
  @HttpCode(204)
  @noStore
  resend(@Req() request: SessionRequest) {
    this.lifecycle.sendVerification(request.candidate.id, request.candidate.email);
  }
}

@Controller("account")
@UseGuards(SessionGuard)
export class SettingsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AccountLifecycle) private readonly lifecycle: AccountLifecycle,
    @Inject(SessionService) private readonly sessions: SessionService) {}

  @Get()
  @noStore
  async details(@Req() request: SessionRequest) {
    const { id } = request.candidate;
    const account = await this.db.user.findUniqueOrThrow({
      where: { id }, select: { email: true, emailVerifiedAt: true, profile: { select: { displayName: true } } },
    });
    return {
      email: account.email,
      verified: Boolean(account.emailVerifiedAt),
      displayName: account.profile?.displayName ?? "",
      sessions: await this.sessions.list(request),
    };
  }

  @Get("verification")
  @noStore
  async verification(@Req() request: SessionRequest) {
    const user = await this.db.user.findUnique({ where: { id: request.candidate.id }, select: { emailVerifiedAt: true } });
    return { verified: Boolean(user?.emailVerifiedAt) };
  }

  @Patch("name")
  @RateLimit("account")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async name(@Req() request: SessionRequest, @Body() body: unknown) {
    const data = validate(z.strictObject({ displayName }), body);
    await this.db.careerProfile.update({ where: { userId: request.candidate.id }, data });
  }

  @Patch("email")
  @RateLimit("account")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async email(@Req() request: SessionRequest, @Body() body: unknown) {
    const data = validate(z.strictObject({ email, currentPassword }), body);
    await this.lifecycle.change(request.candidate.id, data.currentPassword, { email: data.email });
  }

  @Patch("password")
  @RateLimit("account")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async password(@Req() request: SessionRequest, @Body() body: unknown, @Res({ passthrough: true }) response: ServerResponse) {
    const data = validate(z.strictObject({ password: newPassword, currentPassword }), body);
    await this.lifecycle.change(request.candidate.id, data.currentPassword, { password: data.password });
    response.setHeader("Set-Cookie", this.sessions.cookie());
  }

  @Delete("sessions")
  @RateLimit("account")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async revokeOthers(@Req() request: SessionRequest) {
    await this.sessions.revokeOthers(request);
  }

  @Get("export")
  @noStore
  @Header("Content-Disposition", 'attachment; filename="resumepilot-data.json"')
  export(@Req() request: SessionRequest) {
    return this.lifecycle.export(request.candidate.id);
  }

  @Delete()
  @RateLimit("account")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @noStore
  async remove(@Req() request: SessionRequest, @Body() body: unknown, @Res({ passthrough: true }) response: ServerResponse) {
    const data = validate(z.strictObject({ currentPassword }), body);
    await this.lifecycle.remove(request.candidate.id, data.currentPassword);
    response.setHeader("Set-Cookie", this.sessions.cookie());
  }
}
