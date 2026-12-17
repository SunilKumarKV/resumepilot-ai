import {
  Body, Controller, Delete, Get, Header, HttpCode, Inject, Module,
  NotFoundException, Param, Patch, Post, Req, StreamableFile, UseFilters, UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AccountsModule } from "../accounts/accounts.module.js";
import { AnalysisRateFilter, RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { AnalysisModule } from "../analysis/analysis.module.js";
import { AnalysisService } from "../analysis/analysis.service.js";
import { DatabaseModule, DatabaseService } from "../database/database.module.js";
import { renderTextPdf } from "../history/report-pdf.js";
import { letterEdit } from "./document-input.js";
import { ResumeEditorController } from "./resume-editor.controller.js";

function checkedId(value: string) {
  if (!z.uuid().safeParse(value).success) throw new NotFoundException("Document not found.");
  return value;
}
const privateResponse = Header("Cache-Control", "private, no-store");
const attachment = (bytes: Buffer, name: string) => new StreamableFile(bytes, {
  type: "application/pdf", disposition: `attachment; filename="${name}.pdf"`,
});

@Controller("cover-letters")
@UseGuards(SessionGuard)
@UseFilters(AnalysisRateFilter)
class CoverLettersController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AnalysisService) private readonly analysis: AnalysisService) {}

  @Get()
  @privateResponse
  list(@Req() request: SessionRequest) {
    return this.db.coverLetter.findMany({ where: { userId: request.candidate.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100 });
  }

  @Post()
  @RateLimit("ai")
  @UseGuards(OriginGuard)
  @privateResponse
  generate(@Req() request: SessionRequest, @Body() body: unknown) {
    return this.analysis.generateLetter(request.candidate.id, body);
  }

  @Patch(":id")
  @UseGuards(OriginGuard)
  @privateResponse
  async save(@Req() request: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const data = validate(letterEdit, body);
    const result = await this.db.coverLetter.updateManyAndReturn({ where: { id: checkedId(id), userId: request.candidate.id }, data });
    if (!result.length) throw new NotFoundException("Letter not found.");
    return result[0];
  }

  @Delete(":id")
  @UseGuards(OriginGuard)
  @HttpCode(204)
  @privateResponse
  async remove(@Req() request: SessionRequest, @Param("id") id: string) {
    const { count } = await this.db.coverLetter.deleteMany({ where: { id: checkedId(id), userId: request.candidate.id } });
    if (!count) throw new NotFoundException("Letter not found.");
  }

  @Get(":id/pdf")
  @privateResponse
  async pdf(@Req() request: SessionRequest, @Param("id") id: string) {
    const letter = await this.db.coverLetter.findUnique({ where: { id: checkedId(id), userId: request.candidate.id } });
    if (!letter) throw new NotFoundException("Letter not found.");
    return attachment(await renderTextPdf("Cover letter", letter.body), "resumepilot-cover-letter");
  }
}

@Module({
  imports: [AccountsModule, DatabaseModule, AnalysisModule],
  controllers: [CoverLettersController, ResumeEditorController],
})
export class DocumentsModule {}
