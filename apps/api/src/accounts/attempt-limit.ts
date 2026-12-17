import { ArgumentsHost, Catch, type ExceptionFilter, CanActivate, ExecutionContext, HttpException, HttpStatus, Inject, Injectable, SetMetadata, UseGuards, applyDecorators } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { isIP } from "node:net";
import type { ServerResponse } from "node:http";
import { API_ENVIRONMENT, type Environment } from "../config/environment.js";
import type { SessionRequest } from "./session.service.js";

const policies = {
  login: [30, 5, 60],
  register: [30, 5, 60],
  requestReset: [20, 3, 900],
  reset: [20, 5, 900],
  verify: [30, 10, 900],
  resend: [20, 3, 900],
  account: [40, 12, 60],
  upload: [60, 30, 60],
  ai: [120, 40, 60],
} as const;
type Action = keyof typeof policies;
const rateAction = Symbol("rateAction");

@Injectable()
export class AttemptLimit {
  private readonly buckets = new Map<string, { count: number; until: number }>();
  private sweepAfter = 0;

  constructor(@Inject(API_ENVIRONMENT) private readonly env: Environment) {}

  ip(request: SessionRequest) {
    const header = request.headers["x-forwarded-for"];
    // Count from the trusted end. Any client-supplied prefix is ignored.
    const forwarded = typeof header === "string" ? header.split(",").at(-this.env.TRUSTED_PROXY_HOPS)?.trim() : undefined;
    return this.env.TRUSTED_PROXY_HOPS && forwarded && isIP(forwarded) ? forwarded : request.socket.remoteAddress ?? "unknown";
  }

  consume(action: Action, scope: "ip" | "account", id: string, response: ServerResponse) {
    const [ipLimit, accountLimit, seconds] = policies[action];
    const registrationTestIpLimit = this.env.NODE_ENV === "test" && action === "register" ? 100 : ipLimit;
    const limit = scope === "ip" ? registrationTestIpLimit : accountLimit;
    const now = Date.now();
    if (now >= this.sweepAfter) {
      for (const [key, value] of this.buckets) if (value.until <= now) this.buckets.delete(key);
      this.sweepAfter = now + 60_000;
    }
    const key = `${action}:${scope}:${id}`;
    const prior = this.buckets.get(key);
    const bucket = prior && prior.until > now ? prior : { count: 0, until: now + seconds * 1000 };
    if (bucket.count >= limit || (!prior && this.buckets.size >= 50_000)) {
      const retry = Math.max(1, Math.ceil((bucket.until - now) / 1000));
      const minutes = Math.ceil(retry / 60);
      response.setHeader("Retry-After", retry);
      throw new HttpException(`Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    bucket.count++;
    this.buckets.set(key, bucket);
  }
}

@Injectable()
export class RateGuard implements CanActivate {
  constructor(@Inject(AttemptLimit) private readonly attempts: AttemptLimit, @Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const action = this.reflector.get<Action>(rateAction, context.getHandler());
    const http = context.switchToHttp();
    const request = http.getRequest<SessionRequest>();
    const response = http.getResponse<ServerResponse>();
    this.attempts.consume(action, "ip", this.attempts.ip(request), response);
    if (request.candidate) this.attempts.consume(action, "account", request.candidate.id, response);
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
