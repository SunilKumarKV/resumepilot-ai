import { AllowanceModule } from "../billing/allowance.module.js";
import {
  Body, Controller, Get, Header, HttpCode, Inject, InternalServerErrorException, Module,
  Post, Req, Res, UnauthorizedException, UseGuards,
} from "@nestjs/common";
import type { IncomingMessage, ServerResponse } from "node:http";
import { API_ENVIRONMENT, EnvironmentModule } from "../config/environment.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { AccountLifecycle } from "./account-lifecycle.js";
import { ACCOUNT_MAIL, createAccountMail } from "./mail.js";
import { RecoveryController, SettingsController } from "./lifecycle.controller.js";
import { AttemptLimit, RateGuard, RateLimit } from "./attempt-limit.js";
import { OriginGuard } from "./origin.guard.js";
import { hashPassword, verifyPassword } from "./password.js";
import { SessionGuard, SessionService } from "./session.service.js";
import type { SessionRequest } from "./session.service.js";
import { loginSchema, registerSchema, validate } from "./validation.js";

@Controller("auth")
class AccountsController {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AccountLifecycle) private readonly lifecycle: AccountLifecycle,
    @Inject(AttemptLimit) private readonly attempts: AttemptLimit,
  ) {}

  @Post("register")
  @RateLimit("register")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  async register(@Body() body: unknown, @Res({ passthrough: true }) response: ServerResponse) {
    const { email, password, displayName } = validate(registerSchema, body);
    await this.attempts.consume("register", "account", email, response);
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.database.user.create({
        data: { email, passwordHash, profile: { create: { displayName } } },
        select: { id: true, email: true },
      });
      this.lifecycle.sendVerification(user.id, user.email);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
        throw new InternalServerErrorException("The account could not be created.");
      }
    }
    return { message: "You can sign in if your account was created." };
  }

  @Post("login")
  @HttpCode(200)
  @RateLimit("login")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  async login(
    @Body() body: unknown,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { email, password } = validate(loginSchema, body);
    await this.attempts.consume("login", "account", email, response);
    const user = await this.database.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    });
    const valid = await verifyPassword(password, user?.passwordHash);
    if (!user || !valid) throw new UnauthorizedException("Invalid email or password.");

    const token = await this.sessions.create(user.id, user.passwordHash, email, request);
    response.setHeader("Set-Cookie", this.sessions.cookie(token));
    return { id: user.id, email: user.email };
  }

  @Post("logout")
  @HttpCode(204)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  async logout(@Req() request: IncomingMessage, @Res({ passthrough: true }) response: ServerResponse) {
    await this.sessions.revoke(request);
    response.setHeader("Set-Cookie", this.sessions.cookie());
  }

  @Get("me")
  @UseGuards(SessionGuard)
  @Header("Cache-Control", "no-store")
  currentUser(@Req() request: SessionRequest) {
    return request.candidate;
  }
}

@Module({
  imports: [DatabaseModule, EnvironmentModule, AllowanceModule],
  controllers: [AccountsController, RecoveryController, SettingsController],
  providers: [SessionService, SessionGuard, OriginGuard, AttemptLimit, RateGuard, AccountLifecycle,
    { provide: ACCOUNT_MAIL, inject: [API_ENVIRONMENT], useFactory: createAccountMail }],
  exports: [SessionService, EnvironmentModule, RateGuard, AttemptLimit],
})
export class AccountsModule {}
