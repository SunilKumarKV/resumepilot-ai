import { showPracticeJobs } from "../jobs/job-source-kind.js";
import { liveAlternates, presentLiveJobs } from "../jobs/present-live-jobs.js";
import { Controller, Get, Header, Inject, NotFoundException, Query, Req, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { SessionGuard } from "../accounts/session.service.js";
import type { SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { DatabaseService } from "../database/database.module.js";
import { Prisma } from "../generated/prisma/client.js";
import { filteredCampusJobs, liveFilters } from "../jobs/live-filters.js";
import { effectiveProfile, jobFields, ownedResume } from "./comparison.js";
import { scoreListings } from "./recommendations.js";

const preferences = {
  targetRoles: true, preferredLocations: true, preferredWorkModes: true, preferredEmploymentTypes: true,
} as const;
const querySchema = liveFilters.extend({
  resumeId: z.uuid(),
  sort: z.enum(["newest", "match"]).optional(),
  page: z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).optional(),
});
const pageSize = 12;

@Controller("live-recommendations")
@UseGuards(SessionGuard)
export class LiveRecommendationsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get("options")
  @Header("Cache-Control", "private, no-store")
  async options(@Req() request: SessionRequest) {
    const userId = request.candidate.id;
    const [resumes, profile] = await Promise.all([
      this.db.resume.findMany({
        where: { userId, archivedAt: null, builderDraft: false, analysis: { is: { OR: [
          { extraction: { not: Prisma.AnyNull } }, { edits: { not: Prisma.AnyNull } },
        ] } } },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { id: true, fileName: true },
      }),
      this.db.careerProfile.findUniqueOrThrow({ where: { userId }, select: preferences }),
    ]);
    return { resumes, profile, showPracticeJobs: showPracticeJobs() };
  }

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list(@Req() request: SessionRequest, @Query() query: unknown) {
    const { resumeId, page = 1, sort = "match", ...filters } = validate(querySchema, query);
    const userId = request.candidate.id;
    return this.db.$transaction(async (db) => {
      const resume = await ownedResume(db, resumeId, userId);
      if (!resume) throw new NotFoundException("The selected resume was not found.");
      const profile = effectiveProfile(resume.analysis).profile;
      const [listings, saved] = await Promise.all([
        filteredCampusJobs(db, userId, filters).then((where) => db.campusJob.findMany({
          where,
          // Match ranking only scores the newest 2,000 filtered listings.
          ...(sort === "match" && {
            orderBy: [{ postingDate: { sort: "desc" as const, nulls: "last" as const } }, { id: "asc" as const }],
            take: 2_000,
          }),
          select: {
            id: true, company: true, location: true, workMode: true, employmentType: true,
            postingDate: true, closingDate: true, lastCheckedAt: true, applicationUrl: true, provider: true, alternates: liveAlternates(), cell: { select: { name: true } }, ...jobFields,
          },
        })),
        db.careerProfile.findUniqueOrThrow({ where: { userId }, select: preferences }),
      ]);
      const ranked = scoreListings(profile, listings).sort((a, b) =>
        (sort === "match" ? b.unroundedScore - a.unroundedScore : 0) ||
        (b.listing.postingDate?.getTime() ?? -Infinity) - (a.listing.postingDate?.getTime() ?? -Infinity) ||
        a.id.localeCompare(b.id),
      );
      const selected = ranked.slice((page - 1) * pageSize, page * pageSize);
      const presented = await presentLiveJobs(db, selected.map(({ listing }) => listing));
      const matches = selected.map(({ ...match }, index) => {
        const listing = presented[index];
        const exact = (value: string | null, choices: string[]) =>
          value ? choices.some((choice) => choice.toLowerCase() === value.toLowerCase()) : false;
        const role = saved.targetRoles.find((choice) => listing.title.toLowerCase().includes(choice.toLowerCase()));
        return {
          ...match, listing: undefined, sourceKind: listing.sourceKind, provider: listing.provider, providerKind: listing.providerKind,
          company: listing.company, location: listing.location, workMode: listing.workMode, employmentType: listing.employmentType,
          lastCheckedAt: listing.lastCheckedAt, freshness: listing.freshness, closingDate: listing.closingDate, requiredSkills: listing.requiredSkills,
          preferredSkills: listing.preferredSkills, alternates: listing.alternates, source: listing.cell?.name ?? (listing.provider?.startsWith("company:") ? listing.company ?? "Company job board" : listing.provider ?? "Live listing"), postingDate: listing.postingDate, applicationUrl: listing.applicationUrl,
          matchingPreferences: [
            ...(role ? [role] : []),
            ...(exact(listing.location, saved.preferredLocations) ? [listing.location] : []),
            ...(exact(listing.workMode, saved.preferredWorkModes) ? [listing.workMode] : []),
            ...(exact(listing.employmentType, saved.preferredEmploymentTypes) ? [listing.employmentType] : []),
          ],
          priorityGap: match.priorityGaps[0]?.items[0] ?? null,
        };
      });
      return {
        matches, eligibleCount: listings.length, scorableCount: ranked.length,
        nextPage: page * pageSize < ranked.length ? page + 1 : null,
      };
    }, { isolationLevel: "RepeatableRead" });
  }
}
