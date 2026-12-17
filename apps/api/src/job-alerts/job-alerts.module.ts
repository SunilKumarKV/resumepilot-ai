import {
  Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Inject, Module,
  NotFoundException, Param, Patch, Post, Req, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import type { Prisma } from "../generated/prisma/client.js";
import { liveFilters, storedLiveFilters } from "../jobs/live-filters.js";
import { visibleJobAlerts } from "./visible-alerts.js";
import { nextDigest, validTimezone } from "./schedule.js";
import { matchingIds, serial } from "./worker.js";

const missing = () => new NotFoundException("Saved search not found.");
function checkedId(id: string) {
  if (!z.uuid().safeParse(id).success) throw missing();
  return id;
}
const name = z.string().trim().min(1).max(80).refine((value) => !value.includes("\0"));
const createInput = z.strictObject({ name, filters: liveFilters });
const updateInput = createInput.partial().extend({
  frequency: z.enum(["daily", "weekly"]).nullable().optional(),
  timezone: z.string().trim().min(1).max(80).refine(validTimezone, "Enter an IANA timezone, such as Asia/Kolkata.").optional(),
  deadlineReminders: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0);
const searchFields = { id: true, name: true, filters: true, frequency: true, timezone: true, deadlineReminders: true, nextCheckAt: true } as const;

async function unlinkAlerts(tx: Prisma.TransactionClient, userId: string, searchId: string) {
  await tx.$executeRaw`UPDATE job_notifications SET search_ids = array_remove(search_ids, ${searchId}::uuid)
    WHERE user_id = ${userId}::uuid AND ${searchId}::uuid = ANY(search_ids)`;
}

@Controller("saved-job-searches")
@UseGuards(SessionGuard)
class SavedSearchesController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: SessionRequest) {
    return this.db.savedJobSearch.findMany({
      where: { userId: request.candidate.id },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }], select: searchFields,
    });
  }

  @Post()
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  create(@Req() request: SessionRequest, @Body() body: unknown) {
    const userId = request.candidate.id;
    const input = validate(createInput, body);
    return serial(this.db, async (tx) => {
      if (await tx.savedJobSearch.count({ where: { userId } }) >= 25) {
        throw new ConflictException("You can save up to 25 searches. Delete one before adding another.");
      }
      return tx.savedJobSearch.create({ data: { ...input, userId }, select: searchFields });
    });
  }

  @Patch(":id")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  update(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const input = validate(updateInput, body);
    const where = { id: checkedId(id), userId: request.candidate.id };
    return serial(this.db, async (tx) => {
      const search = await tx.savedJobSearch.findUnique({ where });
      if (!search) throw missing();
      const frequency = input.frequency === undefined ? search.frequency : input.frequency;
      const timezone = input.timezone ?? search.timezone;
      const savedFilters = storedLiveFilters.parse(search.filters);
      const filterChanged = input.filters !== undefined && JSON.stringify(input.filters) !== JSON.stringify(savedFilters);
      const reset = !frequency || !search.frequency || filterChanged;
      const reschedule = reset || frequency !== search.frequency || timezone !== search.timezone;
      const now = new Date();
      if (reset && search.frequency) await unlinkAlerts(tx, search.userId, search.id);
      return tx.savedJobSearch.update({
        where,
        data: { ...input,
          ...(reset && { matchedJobIds: frequency ? await matchingIds(tx, search.userId, input.filters ?? savedFilters, now) : [] }),
          ...(reschedule && { nextCheckAt: frequency ? nextDigest(now, frequency, timezone) : null }),
        },
        select: searchFields,
      });
    });
  }

  @Delete(":id")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @Header("Cache-Control", "private, no-store")
  async remove(@Req() request: SessionRequest, @Param("id") id: string) {
    const userId = request.candidate.id;
    await serial(this.db, async (tx) => {
      const { count } = await tx.savedJobSearch.deleteMany({ where: { id: checkedId(id), userId } });
      if (!count) throw missing();
      await unlinkAlerts(tx, userId, id);
    });
  }
}

@Controller("job-notifications")
@UseGuards(SessionGuard)
class JobNotificationsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: SessionRequest) {
    const userId = request.candidate.id;
    return this.db.$transaction(async (tx) => {
      const alerts = await visibleJobAlerts(tx, userId);
      return alerts.map(({ id, createdAt, job, kind }) => ({ id, createdAt, job, kind }));
    }, { isolationLevel: "RepeatableRead" });
  }
}

@Module({ imports: [AccountsModule, DatabaseModule], controllers: [SavedSearchesController, JobNotificationsController] })
export class JobAlertsModule {}
