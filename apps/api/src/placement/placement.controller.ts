import {
  Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Inject, NotFoundException,
  Param, Post, Req, UseGuards,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { email, validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";
import { asCoordinator, placementId } from "./access.js";

const createInput = z.strictObject({ email });
const redeemInput = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const inviteFields = { id: true, email: true, expiresAt: true, redeemedAt: true, revokedAt: true } as const;
const missingInvite = () => new NotFoundException("Invitation is unavailable. Ask your placement cell for a new link.");

@Controller("placement")
@UseGuards(SessionGuard)
export class PlacementController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get("memberships")
  @Header("Cache-Control", "private, no-store")
  memberships(@Req() request: SessionRequest) {
    return this.db.placementMembership.findMany({
      where: { userId: request.candidate.id }, orderBy: [{ cell: { name: "asc" } }, { cellId: "asc" }],
      select: { role: true, cell: { select: { id: true, name: true } } },
    });
  }

  @Get("cells/:cellId/invitations")
  @Header("Cache-Control", "private, no-store")
  invitations(@Req() request: SessionRequest, @Param("cellId") cellId: string) {
    return asCoordinator(this.db, cellId, request.candidate.id, (tx) => tx.placementInvitation.findMany({
      where: { cellId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: inviteFields,
    }));
  }

  @Post("cells/:cellId/invitations")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  createInvite(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Body() body: unknown) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const student = validate(createInput, body);
      const token = randomBytes(32).toString("base64url");
      const invite = await tx.placementInvitation.create({
        data: { ...student, cellId, tokenDigest: digest(token), expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000) },
        select: inviteFields,
      });
      return { ...invite, token };
    });
  }

  @Delete("cells/:cellId/invitations/:id")
  @HttpCode(204)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  revokeInvite(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Param("id") id: string) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const { count } = await tx.placementInvitation.updateMany({
        where: { id: placementId(id), cellId, revokedAt: null, redeemedAt: null }, data: { revokedAt: new Date() },
      });
      if (!count) throw missingInvite();
    });
  }

  @Post("join")
  @HttpCode(200)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  redeem(@Req() request: SessionRequest, @Body() body: unknown) {
    const { token } = validate(redeemInput, body);
    const { id: userId, email: accountEmail } = request.candidate;
    return this.db.$transaction(async (tx) => {
      const now = new Date();
      const [invite] = await tx.placementInvitation.updateManyAndReturn({
        where: { tokenDigest: digest(token), email: accountEmail, revokedAt: null, redeemedAt: null, expiresAt: { gt: now } },
        data: { redeemedAt: now }, select: { cellId: true },
      });
      if (!invite) throw missingInvite();
      await tx.placementMembership.createMany({
        data: { cellId: invite.cellId, userId, role: "student" }, skipDuplicates: true,
      });
      const membership = await tx.placementMembership.findUniqueOrThrow({
        where: { cellId_userId: { cellId: invite.cellId, userId } },
        select: { role: true, cell: { select: { id: true, name: true } } },
      });
      if (membership.role !== "student") throw new ConflictException("You are already a coordinator for this placement cell.");
      return membership;
    });
  }

  @Get("cells/:cellId/students")
  @Header("Cache-Control", "private, no-store")
  students(@Req() request: SessionRequest, @Param("cellId") cellId: string) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const members = await tx.placementMembership.findMany({
        where: { cellId, role: "student" }, orderBy: { createdAt: "desc" },
        select: { userId: true, user: { select: { profile: { select: { displayName: true } } } } },
      });
      return members.map(({ userId, user }) => ({ id: userId, displayName: user.profile?.displayName ?? "Student" }));
    });
  }

  @Delete("cells/:cellId/students/:id")
  @HttpCode(204)
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "private, no-store")
  removeStudent(@Req() request: SessionRequest, @Param("cellId") cellId: string, @Param("id") id: string) {
    return asCoordinator(this.db, cellId, request.candidate.id, async (tx) => {
      const { count } = await tx.placementMembership.deleteMany({ where: { cellId, userId: placementId(id), role: "student" } });
      if (!count) throw new NotFoundException("Student membership not found.");
    });
  }
}
