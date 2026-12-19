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
import { keywordInsertion } from "./keyword-insertion.js";

const publish = comparisonInput.extend({
  revision: z.hash("sha256"), accepted: z.array(z.string().max(120)).min(1).max(40),
});

@Controller("keyword-insertion")
@UseGuards(SessionGuard, OriginGuard)
export class KeywordInsertionController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async context(db: Prisma.TransactionClient, userId: string, input: z.infer<typeof comparisonInput>) {
    const [resume, job] = await Promise.all([
      db.resume.findUnique({ where: { id: input.resumeId, userId, archivedAt: null, builderDraft: false }, include: { analysis: true } }),
      comparisonJob(db, userId, input),
    ]);
    if (!resume || !job) throw new NotFoundException("Resume or job not found.");
    if (!hasReviewedProfile(resume.analysis)) throw new BadRequestException("Review your resume before checking keywords.");
    const content = resumeEditorContent(resume);
    const requirements = "requirements" in job ? job.requirements as { keywords?: unknown } | null : null;
    const keywords = typeof requirements?.keywords === "string" ? requirements.keywords.split(/[\n,;]/u).map((value) => value.trim()).slice(0, 80) : [];
    const proposals = keywordInsertion(content, [...job.requiredSkills, ...job.preferredSkills, ...keywords]);
    const revision = createHash("sha256").update(JSON.stringify([userId, input.resumeId, input.jobId, input.jobSource, job.updatedAt, content, proposals])).digest("hex");
    return { resume, content, proposals, revision };
  }

  @Post()
  @Header("Cache-Control", "private, no-store")
  async preview(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = validate(comparisonInput, body);
    const { proposals, revision } = await this.db.$transaction(
      (db) => this.context(db, candidate.id, input), { isolationLevel: "RepeatableRead" },
    );
    return { proposals, revision };
  }

  @Post("publish")
  @Header("Cache-Control", "private, no-store")
  async save(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = validate(publish, body);
    return this.db.$transaction(async (db) => {
      const { resume, content, proposals, revision } = await this.context(db, candidate.id, input);
      if (input.revision !== revision) throw new ConflictException("The resume or job changed. Review fresh suggestions.");
      const applied = new Set<number>();
      for (const accepted of input.accepted) {
        const proposal = proposals.find(({ keyword }) => keyword === accepted);
        if (!proposal || !("index" in proposal) || applied.has(proposal.index)) {
          throw new BadRequestException("Only distinct supported suggestions can be accepted.");
        }
        content.sections.skills[proposal.index].name = proposal.suggested;
        applied.add(proposal.index);
      }
      return createResumeSnapshot(db, candidate.id, resume.sourceResumeId ?? resume.id, content);
    }, { isolationLevel: "RepeatableRead" });
  }
}
