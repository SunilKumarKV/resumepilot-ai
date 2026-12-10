import {
  Body, ConflictException, Controller, Get, Header, HttpCode, Inject, InternalServerErrorException, Module,
  Post, Req, Res, UnauthorizedException, UseGuards,
} from "@nestjs/common";
import type { IncomingMessage, ServerResponse } from "node:http";
import { EnvironmentModule } from "../config/environment.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { AttemptLimit } from "./attempt-limit.js";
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
    @Inject(AttemptLimit) private readonly attempts: AttemptLimit,
  ) {}

  @Post("register")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  async register(@Body() body: unknown) {
    const { email, password, displayName } = validate(registerSchema, body);
    this.attempts.consume("register", email);
    const passwordHash = await hashPassword(password);
    try {
      return await this.database.user.create({
        data: { email, passwordHash, profile: { create: { displayName } } },
        select: { id: true, email: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException({
          message: "An account already uses this email.",
          fields: { email: "Use another email or sign in." },
        });
      }
      throw new InternalServerErrorException("The account could not be created.");
    }
  }

  @Post("login")
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  async login(
    @Body() body: unknown,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { email, password } = validate(loginSchema, body);
    this.attempts.consume("login", email);
    const user = await this.database.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    });
    const valid = await verifyPassword(password, user?.passwordHash);
    if (!user || !valid) throw new UnauthorizedException("Invalid email or password.");

    const token = await this.sessions.create(user.id, request);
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
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [AccountsController],
  providers: [SessionService, SessionGuard, OriginGuard, AttemptLimit],
  exports: [SessionService, EnvironmentModule],
})
export class AccountsModule {}
