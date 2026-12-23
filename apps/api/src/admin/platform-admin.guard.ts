import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import type { SessionRequest } from "../accounts/session.service.js";
import { DatabaseService } from "../database/database.module.js";
import { requirePlatformAdmin } from "./operations.js";

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async canActivate(context: ExecutionContext) {
    const { candidate } = context.switchToHttp().getRequest<SessionRequest>();
    await requirePlatformAdmin(this.db, candidate.id);
    return true;
  }
}

