import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { IncomingMessage } from "node:http";
import { API_ENVIRONMENT } from "../config/environment.js";
import type { Environment } from "../config/environment.js";

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(API_ENVIRONMENT) private readonly environment: Environment) {}

  canActivate(context: ExecutionContext): boolean {
    const { headers } = context.switchToHttp().getRequest<IncomingMessage>();
    if (headers.origin !== this.environment.WEB_ORIGIN) {
      throw new ForbiddenException("Unexpected request origin.");
    }
    return true;
  }
}
