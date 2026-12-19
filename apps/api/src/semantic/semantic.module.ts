import { AllowanceModule } from "../billing/allowance.module.js";
import { Body, Controller, Header, Inject, Module, Post, Req, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseModule } from "../database/database.module.js";
import { Embeddings } from "./embeddings.js";
import { JobIndex } from "./job-index.js";
import { SemanticSearch } from "./search.js";

const input = z.strictObject({ resumeId: z.uuid(), jobId: z.uuid(), consent: z.literal(true) });

@Controller("semantic-relevance")
@UseGuards(SessionGuard, OriginGuard)
class SimilarityController {
  constructor(@Inject(SemanticSearch) private readonly search: SemanticSearch) {}

  @Post()
  @RateLimit("ai")
  @Header("Cache-Control", "private, no-store")
  result(@Req() request: SessionRequest, @Body() body: unknown) {
    const { resumeId, jobId } = validate(input, body);
    return this.search.similarity(request.candidate.id, resumeId, jobId);
  }
}

@Module({
  imports: [AllowanceModule, DatabaseModule, AccountsModule],
  controllers: [SimilarityController],
  providers: [Embeddings, JobIndex, SemanticSearch],
  exports: [JobIndex, SemanticSearch],
})
export class SemanticModule {}
