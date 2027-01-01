import { Allowance } from "../billing/allowance.js";
import { ArgumentsHost, Catch, type ExceptionFilter, CanActivate, ExecutionContext, HttpException, Inject, Injectable,
  ServiceUnavailableException, SetMetadata, UseGuards, applyDecorators } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { BlockList, isIP } from "node:net";
import { createHash } from "node:crypto";
import type { ServerResponse } from "node:http";
import { API_ENVIRONMENT, type Environment } from "../config/environment.js";
import { DatabaseService } from "../database/database.module.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { SessionRequest } from "./session.service.js";
import { signedClientIp } from "./signed-client-ip.js";

const policies = {
  login: [30, 5, 60],
  register: [30, 5, 60],
  requestReset: [20, 3, 900],
  reset: [20, 5, 900],
  verify: [30, 10, 900],
  resend: [20, 3, 900],
  account: [40, 12, 60],
  feedback: [30, 5, 900],
  companySuggestion: [20, 5, 3600],
  importJobUrl: [40, 10, 86400],
  savedExternalJob: [120, 60, 60],
  upload: [60, 30, 60],
  ai: [120, 40, 60],
} as const;
type Action = keyof typeof policies;
const rateAction = Symbol("rateAction");

export function ratePolicy(handler: object): Action | undefined {
  return Reflect.getMetadata(rateAction, handler);
}

@Injectable()
export class AttemptLimit {
  private readonly buckets = new Map<string, { count: number; until: number }>();
  private readonly trusted = new BlockList();
  private readonly shared: boolean;
  private sweepAfter = 0;

  constructor(
    @Inject(API_ENVIRONMENT) private readonly env: Environment,
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(Allowance) private readonly allowance: Allowance,
  ) {
    this.shared = env.NODE_ENV === "production" || env.RATE_LIMIT_BACKEND === "postgres";
    for (const cidr of env.TRUSTED_PROXY_CIDRS) {
      const [address, bits] = cidr.split("/");
      const kind = isIP(address) === 4 ? "ipv4" : "ipv6";
      if (bits === undefined) this.trusted.addAddress(address, kind);
      else this.trusted.addSubnet(address, Number(bits), kind);
    }
  }

  ip(request: SessionRequest) {
    const attested = signedClientIp(request.headers["x-client-ip-signed"], this.env.INTERNAL_PROXY_SECRET);
    if (attested) return attested;
    const peer = request.socket.remoteAddress ?? "unknown";
    const normalized = peer.replace(/^::ffff:/i, "");
    const family = isIP(normalized);
    if (!this.env.TRUSTED_PROXY_HOPS || !family || !this.trusted.check(normalized, family === 4 ? "ipv4" : "ipv6")) return normalized;
    const header = request.headers["x-forwarded-for"];
    // Only the ingress can supply the trusted rightmost hops.
    const forwarded = typeof header === "string" ? header.split(",").at(-this.env.TRUSTED_PROXY_HOPS)?.trim().replace(/^::ffff:/i, "") : undefined;
    if (!forwarded || !isIP(forwarded)) return normalized;
    if (isIP(forwarded) === 4) return forwarded;
    const url = URL.parse(`http://[${forwarded}]/`);
    return url?.hostname.slice(1, -1) || normalized;
  }

  private async charge(key: string, limit: number, seconds: number, tx: Prisma.TransactionClient) {
    const id = createHash("sha256").update(key).digest("hex");
    if (this.shared) {
      const [bucket] = await tx.$queryRaw<Array<{ count: number; remaining: number }>>`
        INSERT INTO rate_buckets (key, count, expires_at)
        VALUES (${id}, 1, statement_timestamp() + ${seconds}::int * interval '1 second')
        ON CONFLICT (key) DO UPDATE SET
          count = CASE WHEN rate_buckets.expires_at <= statement_timestamp() THEN 1
                       ELSE least(rate_buckets.count + 1, ${limit + 1}::int) END,
          expires_at = CASE WHEN rate_buckets.expires_at <= statement_timestamp() THEN EXCLUDED.expires_at
                           ELSE rate_buckets.expires_at END
        RETURNING count, greatest(1, ceil(extract(epoch FROM expires_at - statement_timestamp())))::int AS remaining`;
      if (bucket.count > limit) throw new AnalysisRateException(bucket.remaining);
      return;
    }

    const now = Date.now();
    if (now >= this.sweepAfter) {
      for (const [key, value] of this.buckets) if (value.until <= now) this.buckets.delete(key);
      this.sweepAfter = now + 60_000;
    }
    const prior = this.buckets.get(id);
    const bucket = prior && prior.until > now ? prior : { count: 0, until: now + seconds * 1000 };
    if (bucket.count >= limit || (!prior && this.buckets.size >= 50_000)) {
      throw new AnalysisRateException(Math.max(1, Math.ceil((bucket.until - now) / 1000)));
    }
    bucket.count++;
    this.buckets.set(id, bucket);
  }

  private async protect(run: () => Promise<void>, response?: ServerResponse) {
    try { await run(); }
    catch (error) {
      if (error instanceof AnalysisRateException) {
        response?.setHeader("Retry-After", error.retryAfter);
        throw error;
      }
      response?.setHeader("Retry-After", 5);
      throw new ServiceUnavailableException("Request limits are temporarily unavailable. Try again shortly.");
    }
  }

  consume(action: Action, scope: "ip" | "account", id: string, response: ServerResponse) {
    const [ipLimit, accountLimit, seconds] = policies[action];
    const registrationTestIpLimit = this.env.NODE_ENV === "test" && action === "register" ? 100 : ipLimit;
    return this.protect(() => this.charge(`${action}:${scope}:${id}`, scope === "ip" ? registrationTestIpLimit : accountLimit, seconds, this.db), response);
  }

  async generation(userId: string, tx?: Prisma.TransactionClient, allowanceReserved = false) {
    // A denied account or global budget rolls back both PostgreSQL charges.
    await this.protect(async () => {
      const charge = async (client: Prisma.TransactionClient) => {
        await this.charge(`generation:daily:${userId}`, 60, 86_400, client);
        await this.charge(`generation:account:${userId}`, 3, 60, client);
        await this.charge("generation:global", 30, 60, client);
      };
      if (tx) await charge(tx);
      else if (this.shared) await this.db.$transaction(charge);
      else await charge(this.db);
    });
    if (!allowanceReserved) await this.allowance.reserve(userId, tx);
  }
}

@Injectable()
export class RateGuard implements CanActivate {
  constructor(@Inject(AttemptLimit) private readonly attempts: AttemptLimit, @Inject(Reflector) private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    const action = this.reflector.get<Action>(rateAction, context.getHandler());
    const http = context.switchToHttp();
    const request = http.getRequest<SessionRequest>();
    const response = http.getResponse<ServerResponse>();
    await this.attempts.consume(action, "ip", this.attempts.ip(request), response);
    if (request.candidate) await this.attempts.consume(action, "account", request.candidate.id, response);
    return true;
  }
}

export function RateLimit(action: Action) {
  return applyDecorators(SetMetadata(rateAction, action), UseGuards(RateGuard));
}

export class AnalysisRateException extends HttpException {
  constructor(readonly retryAfter: number) {
    const minutes = Math.ceil(retryAfter / 60);
    super(`Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`, 429);
  }
}

@Catch(AnalysisRateException)
export class AnalysisRateFilter implements ExceptionFilter<AnalysisRateException> {
  catch(error: AnalysisRateException, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    response.statusCode = 429;
    response.setHeader("Retry-After", error.retryAfter);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ statusCode: 429, message: error.message }));
  }
}
