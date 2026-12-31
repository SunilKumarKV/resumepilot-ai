import { productionReportVisibility } from "../jobs/production-visibility.js";
import {
  BadRequestException, Body, ConflictException, Controller, Get, Header, Inject, NotFoundException,
  Param, Patch, Post, Req, UseFilters, UseGuards,
} from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { AnalysisRateFilter, RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { AnalysisService } from "../analysis/analysis.service.js";
import { practiceText } from "../analysis/interview-practice.js";
import { DatabaseService } from "../database/database.module.js";
import { Prisma, type CareerGoal } from "../generated/prisma/client.js";
import { comparisonJob, effectiveProfile, ownedResume } from "../matching/comparison.js";
import { catalog, contextInput, goalInput, milestoneStatus, planInput, supportedResources, type CareerContext, type Evidence, type Milestone } from "./roadmap.js";

import { learningResource } from "./learning-plans.js";
import { canonicalSkill } from "../matching/skills.js";
import { SemanticSearch } from "../semantic/search.js";
import { campusJobWhere } from "../placement/access.js";

const explorationInput = z.strictObject({ question: contextInput.shape.question, consent: z.literal(true), provider: z.enum(["fake", "gemini"]) });
const privateResponse = Header("Cache-Control", "private, no-store");
const missing = () => new NotFoundException("Career goal or selected context not found.");
const version = z.number().int().nonnegative();
const goalChange = z.discriminatedUnion("action", [
  goalInput.extend({ action: z.literal("edit"), version }),
  z.strictObject({ action: z.literal("archive"), archived: z.boolean(), version }),
  z.strictObject({ action: z.literal("milestone"), milestoneId: z.uuid(), status: milestoneStatus, version }),
]);
const generateInput = contextInput.extend({ preview: z.hash("sha256"), provider: z.enum(["fake", "gemini"]) });
const selectedGap = z.object({ category: z.enum(["required", "preferred", "experience"]),
  items: z.array(z.object({ requirement: z.string() })) });
const reviewTopic = z.object({ topic: z.string(), kind: z.string(),
  dimensions: z.object({ relevance: z.number(), clarity: z.number(), evidence: z.number(), accuracy: z.number().nullable() }) });

const clean = (value: string, max = 140) => Array.from(practiceText(value)).slice(0, max).join("");
const date = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
const milestoneKey = ({ evidence, title }: Pick<Milestone, "evidence" | "title">) =>
  evidence.source === "Candidate's career goal" ? `manual:${title.toLowerCase()}` : evidence.topic.toLowerCase();
const wireGoal = ({ id, role, weeklyMinutes, targetDate, job, archivedAt, milestones, version }: CareerGoal) =>
  ({ id, role, weeklyMinutes, targetDate: date(targetDate), job, archivedAt, milestones, version });

@Controller("career")
@UseGuards(SessionGuard)
@UseFilters(AnalysisRateFilter)
export class CareerController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AnalysisService) private readonly analysis: AnalysisService,
    @Inject(SemanticSearch) private readonly semantic: SemanticSearch,
  ) {}

  @Get()
  @privateResponse
  async list(@Req() { candidate }: SessionRequest) {
    const userId = candidate.id;
    const [goals, profile, resumes, comparisons, interviews] = await Promise.all([
      this.db.careerGoal.findMany({ where: { userId }, orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { updatedAt: "desc" }, { id: "asc" }], take: 100 }),
      this.db.careerProfile.findUnique({ where: { userId }, select: { targetRoles: true } }),
      this.db.resume.findMany({ where: { userId, builderDraft: false, archivedAt: null, analysis: { is: { OR: [
        { extraction: { not: Prisma.AnyNull } }, { edits: { not: Prisma.AnyNull } },
      ] } } }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, fileName: true } }),
      this.db.savedAnalysis.findMany({ where: { userId, ...await productionReportVisibility(this.db) }, orderBy: { createdAt: "desc" }, take: 50,
        select: { id: true, jobTitle: true, createdAt: true } }),
      this.db.mockInterview.findMany({ where: { userId, feedback: { not: Prisma.DbNull } }, orderBy: { createdAt: "desc" }, take: 50,
        select: { id: true, role: true, createdAt: true } }),
    ]);
    return { goals: goals.map(wireGoal), roleDefaults: profile?.targetRoles ?? [], resumes, comparisons, interviews,
      provider: this.analysis.jobAnalysisProvider(), catalog,
      salary: { status: "unavailable", message: "No verified salary source covers your selected role and experience." } };
  }

  @Post("learning-gaps")
  @privateResponse
  @UseGuards(OriginGuard)
  @RateLimit("ai")
  async learningGaps(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const { resumeId } = validate(z.strictObject({ resumeId: z.uuid(), consent: z.literal(true) }), body);
    const userId = candidate.id;
    const resume = await ownedResume(this.db, resumeId, userId);
    if (!resume) throw missing();
    const { profile } = effectiveProfile(resume.analysis);
    const known = new Set(profile.skills.map(({ name }) => canonicalSkill(name)));
    const listings = await this.db.jobDescription.findMany({
      where: { userId, practice: false }, select: { id: true, title: true, requiredSkills: true, preferredSkills: true },
    });
    const groups = new Map<string, { skill: string; listings: { id: string; title: string }[] }>();
    for (const listing of listings) {
      const counted = new Set<string>();
      for (const value of [...listing.requiredSkills, ...listing.preferredSkills]) {
        const skill = clean(value, 80);
        const key = canonicalSkill(skill);
        if (!key || known.has(key) || counted.has(key)) continue;
        counted.add(key);
        const group = groups.get(key) ?? { skill, listings: [] };
        group.listings.push({ id: listing.id, title: listing.title });
        groups.set(key, group);
      }
    }
    const gaps = [...groups.values()].sort((left, right) =>
      right.listings.length - left.listings.length || left.skill.localeCompare(right.skill)).slice(0, 5);
    const plans = gaps.length ? await this.analysis.careerLearningPlans(userId, gaps.map(({ skill }) => skill)) : [];
    return { listingCount: listings.length, suggestions: gaps.map((gap, index) => ({
      ...gap, steps: plans[index], resource: learningResource(gap.skill),
    })) };
  }

  private async fields(userId: string, input: z.infer<typeof goalInput>, previous?: CareerGoal) {
    const { role, weeklyMinutes, targetDate, job } = input;
    let linked: Prisma.InputJsonValue | typeof Prisma.DbNull = Prisma.DbNull;
    if (job) {
      const before = previous?.job as { jobId?: string; jobSource?: string } | null;
      if (before?.jobId === job.jobId && before.jobSource === job.jobSource && previous?.job) linked = previous.job;
      else {
        const found = await comparisonJob(this.db, userId, job);
        if (!found) throw missing();
        linked = { ...job, title: found.title };
      }
    }
    return { role, weeklyMinutes, targetDate: targetDate ? new Date(`${targetDate}T00:00:00Z`) : null, job: linked };
  }

  @Post()
  @privateResponse
  @UseGuards(OriginGuard)
  async create(@Req() { candidate }: SessionRequest, @Body() body: unknown) {
    const input = validate(goalInput, body);
    const fields = await this.fields(candidate.id, input);
    return wireGoal(await this.db.careerGoal.create({ data: { ...fields, userId: candidate.id, milestones: [] } }));
  }

  private async find(id: string, userId: string) {
    if (!z.uuid().safeParse(id).success) throw missing();
    const goal = await this.db.careerGoal.findUnique({ where: { id, userId } });
    if (!goal) throw missing();
    return goal;
  }

  private async update(goal: CareerGoal, version: number, data: Prisma.CareerGoalUpdateManyMutationInput) {
    const [updated] = await this.db.careerGoal.updateManyAndReturn({
      where: { id: goal.id, userId: goal.userId, version }, data: { ...data, version: { increment: 1 } },
    });
    if (!updated) throw new ConflictException("The goal changed. Reload it before saving.");
    return wireGoal(updated);
  }

  @Patch(":id")
  @privateResponse
  @UseGuards(OriginGuard)
  async change(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const goal = await this.find(id, candidate.id);
    const input = validate(goalChange, body);
    if (input.action === "archive") return this.update(goal, input.version, { archivedAt: input.archived ? new Date() : null });
    if (goal.archivedAt) throw new ConflictException("Restore this goal before editing it.");
    if (input.action === "edit") return this.update(goal, input.version, await this.fields(candidate.id, input, goal));
    const milestones = goal.milestones as Milestone[];
    if (!milestones.some(({ id }) => id === input.milestoneId)) throw missing();
    return this.update(goal, input.version, {
      milestones: milestones.map((item) => item.id === input.milestoneId ? { ...item, status: input.status } : item),
    });
  }

  @Post(":id/plan")
  @privateResponse
  @UseGuards(OriginGuard)
  async save(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const goal = await this.find(id, candidate.id);
    if (goal.archivedAt) throw new ConflictException("Restore this goal before editing it.");
    const input = validate(planInput, body);
    const previous = goal.milestones as Milestone[];
    const completed = previous.filter(({ status }) => status === "complete");
    const priorKeys = new Set(completed.map(milestoneKey));
    if (input.milestones.some(({ evidence, resourceIds }) => !supportedResources(evidence, resourceIds))) {
      throw new BadRequestException("Choose resources from the catalog that fit each milestone topic.");
    }
    const next = input.milestones.filter((item) => !priorKeys.has(milestoneKey(item)));
    if (new Set(next.map(milestoneKey)).size !== next.length) throw new BadRequestException("Choose one milestone per topic.");
    if (next.reduce((sum, item) => sum + item.minutes, 0) > goal.weeklyMinutes) {
      throw new BadRequestException("Keep new milestones within your weekly study time.");
    }
    if (completed.length + next.length > 200) throw new ConflictException("Start a new goal to add more milestones.");
    const milestones = [...completed, ...next.map((item): Milestone => {
      const existing = previous.find((old) => milestoneKey(old) === milestoneKey(item) && old.task === item.task);
      return { ...item, id: existing?.id ?? randomUUID(), status: existing?.status ?? "todo" };
    })];
    return this.update(goal, input.version, { milestones });
  }

  private async context(goal: CareerGoal, selection: z.infer<typeof contextInput>): Promise<CareerContext> {
    if (goal.archivedAt) throw new ConflictException("Restore this goal before requesting guidance.");
    const { userId } = goal;
    const [resume, comparison, interview] = await Promise.all([
      selection.resumeId ? ownedResume(this.db, selection.resumeId, userId) : null,
      selection.comparisonId ? this.db.savedAnalysis.findUnique({
        where: { id: selection.comparisonId, userId, ...await productionReportVisibility(this.db) }, select: { jobTitle: true, snapshot: true },
      }) : null,
      selection.interviewId ? this.db.mockInterview.findUnique({
        where: { id: selection.interviewId, userId, feedback: { not: Prisma.DbNull } }, select: { role: true, feedback: true },
      }) : null,
    ]);
    if ((selection.resumeId && !resume) || (selection.comparisonId && !comparison) || (selection.interviewId && !interview)) throw missing();
    const evidence: Evidence[] = [];
    if (comparison) {
      const gaps = z.object({ result: z.object({ gaps: z.array(selectedGap) }) }).safeParse(comparison.snapshot);
      for (const group of gaps.data?.result.gaps ?? []) {
        evidence.push(...group.items.slice(0, 3).map(({ requirement }) =>
          ({ kind: group.category, topic: clean(requirement), source: clean(comparison.jobTitle) || "Saved comparison" })));
      }
    }
    if (interview) {
      const feedback = z.object({ answers: z.array(reviewTopic) }).safeParse(interview.feedback);
      for (const { topic, kind, dimensions } of feedback.data?.answers ?? []) {
        if (Object.values(dimensions).some((rating) => rating !== null && rating < 2)) {
          evidence.push({ kind: "interview", topic: clean(topic), source: clean(interview.role) || "Mock interview" });
          if (kind === "behavioral" && dimensions.evidence < 2) {
            evidence.push({ kind: "interview", topic: "Behavioral examples using STAR", source: clean(interview.role) || "Mock interview" });
          }
        }
      }
    }
    if (resume) {
      const { profile } = effectiveProfile(resume.analysis);
      evidence.push(...profile.skills.slice(0, 5).map(({ name }) =>
        ({ kind: "reviewed_skill" as const, topic: clean(name), source: "Reviewed resume skills" })));
    }
    const role = clean(goal.role, 120) || "Target role";
    const question = clean(selection.question, 600);
    if (!question || question === "[redacted]") throw new BadRequestException("Enter a career question without contact details.");
    const unique = new Map<string, Evidence>();
    for (const entry of evidence) {
      const key = entry.topic.toLowerCase();
      if (entry.topic && entry.topic !== "[redacted]" && !unique.has(key)) unique.set(key, entry);
    }
    return { role, weeklyMinutes: goal.weeklyMinutes, targetDate: date(goal.targetDate), question,
      evidence: [...Array.from(unique.values()).slice(0, 19), ...(!unique.has(role.toLowerCase()) ? [{ kind: "role" as const, topic: role, source: "Career goal" }] : [])] };
  }

  private token(goal: CareerGoal, context: CareerContext) {
    return createHash("sha256").update(JSON.stringify([goal.id, goal.version, context])).digest("hex");
  }

  @Post(":id/preview")
  @privateResponse
  @UseGuards(OriginGuard)
  async preview(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const goal = await this.find(id, candidate.id);
    const context = await this.context(goal, validate(contextInput, body));
    return { context, preview: this.token(goal, context), provider: this.analysis.jobAnalysisProvider() };
  }

  @Post(":id/generate")
  @privateResponse
  @UseGuards(OriginGuard)
  @RateLimit("ai")
  async generate(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const goal = await this.find(id, candidate.id);
    const { preview, provider, ...selection } = validate(generateInput, body);
    const context = await this.context(goal, selection);
    if (preview !== this.token(goal, context)) throw new ConflictException("The selected context changed. Review a fresh preview.");
    return { version: goal.version, milestones: await this.analysis.careerRoadmap(candidate.id, provider, context) };
  }
  @Post(":id/explore")
  @privateResponse
  @UseGuards(OriginGuard)
  @RateLimit("ai")
  async explore(@Req() { candidate }: SessionRequest, @Param("id") id: string, @Body() body: unknown) {
    const goal = await this.find(id, candidate.id);
    if (goal.archivedAt) throw new ConflictException("Restore this goal before requesting guidance.");
    const input = validate(explorationInput, body);
    if (input.provider !== this.analysis.jobAnalysisProvider()) throw new ConflictException("The provider changed. Reopen Career Assistant.");
    const question = clean(input.question, 600);
    if (!question) throw new BadRequestException("Enter a role question without contact details.");
    const sources = await this.semantic.withQuery(candidate.id, question, (tx, vector) =>
      this.semantic.rank(tx, candidate.id, { q: question }, 4, 0, vector));
    const evidence = (sources ?? []).map(({ id, title, description }) => ({
      kind: "role" as const, source: id, topic: clean(title), excerpt: clean(description, 360),
    })).filter(({ topic, excerpt }) => topic && excerpt && excerpt !== "[redacted]");
    if (evidence.length < 2) return { state: "sparse" as const, suggestions: [] };
    const plan = await this.analysis.careerRoadmap(candidate.id, input.provider, {
      role: clean(goal.role, 120) || "Target role", weeklyMinutes: goal.weeklyMinutes,
      targetDate: date(goal.targetDate), question, evidence,
    }, true);
    const ids = evidence.map(({ source }) => source);
    const currentlyVisible = await this.db.campusJob.findMany({
      where: { id: { in: ids }, ...campusJobWhere(candidate.id) }, select: { id: true, title: true, description: true },
    });
    const byId = new Map(currentlyVisible.map((listing) => [listing.id, listing]));
    const suggestions = plan.flatMap(({ task, evidence: reference }) => {
      const source = evidence.find(({ source }) => source === reference.source);
      const current = byId.get(reference.source);
      if (!source || !current || clean(current.title) !== source.topic || clean(current.description.slice(0, 2000), 360) !== source.excerpt) return [];
      return [{ task, source: { id: source.source, title: source.topic, excerpt: source.excerpt } }];
    });
    return { state: suggestions.length ? "ready" as const : "sparse" as const, suggestions };
  }

}
