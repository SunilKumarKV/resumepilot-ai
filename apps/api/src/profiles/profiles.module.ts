import {
  Body, Controller, Get, Header, Inject, Module, Patch, Req, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { displayName, validate } from "../accounts/validation.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { ExperienceLevel } from "../generated/prisma/client.js";

const profileFields = { displayName: true, targetRoles: true, experience: true, preferredLocations: true, preferredWorkModes: true, preferredEmploymentTypes: true } as const;
const preferenceList = z.array(z.string().trim().min(1).max(80).refine((value) => !value.includes("\0"))).max(8);
const profileUpdate = z.strictObject({
  displayName,
  targetRoles: z.array(z.string().trim().min(1, "Enter a role.").max(80, "Use at most 80 characters per role."))
    .max(8, "Enter up to eight roles."),
  preferredLocations: preferenceList,
  preferredWorkModes: preferenceList,
  preferredEmploymentTypes: preferenceList,
  experience: z.enum(ExperienceLevel, "Choose an experience level from the list.").nullable(),
}).partial().refine((update) => Object.keys(update).length > 0);

@Controller("profile")
class ProfilesController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get()
  @UseGuards(SessionGuard)
  @Header("Cache-Control", "no-store")
  getProfile(@Req() request: SessionRequest) {
    return this.database.careerProfile.findUniqueOrThrow({
      where: { userId: request.candidate.id },
      select: profileFields,
    });
  }

  @Patch()
  @UseGuards(OriginGuard, SessionGuard)
  @Header("Cache-Control", "no-store")
  updateProfile(@Req() request: SessionRequest, @Body() body: unknown) {
    return this.database.careerProfile.update({
      where: { userId: request.candidate.id },
      data: validate(profileUpdate, body),
      select: profileFields,
    });
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [ProfilesController],
})
export class ProfilesModule {}
