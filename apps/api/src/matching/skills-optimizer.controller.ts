import { createHash } from "node:crypto";
import {
  BadRequestException, Body, ConflictException, Controller, Header, Inject, NotFoundException, Post, Req, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";
import { createResumeSnapshot, resumeEditorContent } from "../documents/resume-snapshot.js";
import type { Prisma } from "../generated/prisma/client.js";
import { comparisonInput, comparisonJob, hasReviewedProfile } from "./comparison.js";
import { optimizeSkills } from "./skills-optimizer.js";

const publish = comparisonInput.extend({ revision: z.hash("sha256"), accepted: z.literal(true) });
const privateResponse = Header("Cache-Control", "private, no-store");

@Controller("skills-optimizer")
@UseGuards(SessionGuard, OriginGuard)
export class SkillsOptimizerController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async context(db: Prisma.TransactionClient, userId: string, input: z.infer<typeof comparisonInput>) {
    const [resume, job] = await Promise.all([
      db.resume.findUnique({ where: { id: input.resumeId, userId, archivedAt: null, builderDraft: false }, include: { analysis: true } }),
      comparisonJob(db, userId, input),
    ]);
    if (!resume || !job) throw new NotFoundException("Resume or job not found.");
    if (!hasReviewedProfile(resume.analysis)) throw new BadRequestException("Review your resume before optimizing skills.");
    const content = resumeEditorContent(resume);
    const groups = optimizeSkills(content.sections.skills, job);
    const revision = createHash("sha256").update(JSON.stringify([userId, input.resumeId, input.jobId, input.jobSource, job.updatedAt, content, groups])).digest("hex");
    return { resume, content, groups, revision };
  }

  @Post()
  @privateResponse
  async preview(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = validate(comparisonInput, body);
    const { content, groups, revision } = await this.db.$transaction(
      (db) => this.context(db, candidate.id, input), { isolationLevel: "RepeatableRead" },
    );
    return { original: content.sections.skills.map(({ name }) => name), groups, revision };
  }

  @Post("publish")
  @privateResponse
  async save(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = validate(publish, body);
    return this.db.$transaction(async (db) => {
      const { resume, content, groups, revision } = await this.context(db, candidate.id, input);
      if (input.revision !== revision) throw new ConflictException("The resume or job changed. Review the updated order.");
      if (!content.sections.skills.length) throw new BadRequestException("Add reviewed skills before optimizing their order.");
      content.sections.skills = groups.flatMap(({ skills }) => skills);
      return createResumeSnapshot(db, candidate.id, resume.sourceResumeId ?? resume.id, content);
    }, { isolationLevel: "RepeatableRead" });
  }
}
