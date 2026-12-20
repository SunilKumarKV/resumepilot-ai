import {
  Body, Controller, Header, HttpCode, Inject, NotFoundException, Post, Req, UseGuards,
} from "@nestjs/common";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";
import { comparisonInput, comparisonJob, effectiveProfile, hasReviewedProfile, ownedResume } from "../matching/comparison.js";
import { progression } from "./progression.js";

@Controller("career/progression")
@UseGuards(SessionGuard, OriginGuard)
export class CareerProgressionController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Post()
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async preview(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = validate(comparisonInput, body);
    const [resume, job] = await Promise.all([
      ownedResume(this.db, input.resumeId, candidate.id), comparisonJob(this.db, candidate.id, input),
    ]);
    if (!resume || !job) throw new NotFoundException("Resume or target job not found.");
    const reviewed = hasReviewedProfile(resume.analysis) ? effectiveProfile(resume.analysis).profile.skills : [];
    return progression(reviewed.map((skill) => ({ name: skill.name, excerpt: skill.origin === "ai" ? skill.sourceExcerpt : null })), job);
  }
}
