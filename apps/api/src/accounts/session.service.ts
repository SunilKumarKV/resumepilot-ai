import {
  CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { API_ENVIRONMENT } from "../config/environment.js";
import type { Environment } from "../config/environment.js";
import { privateAccountWrite } from "./private-write.js";
import { DatabaseService } from "../database/database.module.js";

const sessionSeconds = 60 * 60 * 24 * 7;
export type SessionUser = { id: string; email: string };
export type SessionRequest = IncomingMessage & { candidate: SessionUser };

@Injectable()
export class SessionService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly environment: Environment,
  ) {}

  private get cookieName(): string {
    return this.environment.NODE_ENV === "production" ? "__Host-resumepilot_session" : "resumepilot_session";
  }

  cookie(token = "", maxAge = token ? sessionSeconds : 0): string {
    const secure = this.environment.NODE_ENV === "production" ? "; Secure" : "";
    return `${this.cookieName}=${token}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax${secure}`;
  }

  private digest(request: IncomingMessage): string | undefined {
    const prefix = `${this.cookieName}=`;
    const cookie = request.headers.cookie?.split(";").map((part) => part.trim())
      .find((part) => part.startsWith(prefix));
    const token = cookie?.slice(prefix.length);
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? this.hash(token) : undefined;
  }

  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  async create(userId: string, passwordHash: string, email: string, request: IncomingMessage): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    const now = new Date();
    const previousDigest = this.digest(request);
    await privateAccountWrite(() => this.database.$transaction(async (tx) => {
      const users = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM users WHERE id = ${userId}::uuid AND password_hash = ${passwordHash} AND email = ${email} AND suspended_at IS NULL FOR UPDATE
      `;
      if (!users.length) throw new UnauthorizedException("Invalid email or password.");
      await tx.session.deleteMany({
        where: {
          OR: [
            { userId, expiresAt: { lte: now } },
            ...(previousDigest ? [{ tokenDigest: previousDigest }] : []),
          ],
        },
      });
      await tx.session.create({
        data: {
          userId,
          tokenDigest: this.hash(token),
          expiresAt: new Date(now.getTime() + sessionSeconds * 1000),
        },
      });
    }));
    return token;
  }

  async list(request: SessionRequest) {
    const current = this.digest(request);
    const sessions = await this.database.session.findMany({
      where: { userId: request.candidate.id, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { tokenDigest: true, createdAt: true, expiresAt: true },
    });
    return sessions.map(({ tokenDigest, ...session }) => ({ ...session, current: tokenDigest === current }));
  }

  async revokeOthers(request: SessionRequest) {
    const current = this.digest(request);
    if (!current) return;
    await this.database.session.deleteMany({ where: { userId: request.candidate.id, tokenDigest: { not: current } } });
  }

  async revoke(request: IncomingMessage): Promise<void> {
    const tokenDigest = this.digest(request);
    if (tokenDigest) await this.database.session.deleteMany({ where: { tokenDigest } });
  }

  async currentUser(request: IncomingMessage): Promise<SessionUser | undefined> {
    const tokenDigest = this.digest(request);
    if (!tokenDigest) return undefined;

    const session = await this.database.session.findFirst({
      where: { tokenDigest, expiresAt: { gt: new Date() }, user: { suspendedAt: null } },
      select: { user: { select: { id: true, email: true } } },
    });
    return session?.user;
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(SessionService) private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const candidate = await this.sessions.currentUser(request);
    if (!candidate) throw new UnauthorizedException("Sign in to continue.");
    request.candidate = candidate;
    return true;
  }
}
