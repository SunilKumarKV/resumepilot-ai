import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { campusJobWhere, utcDay } from "../placement/access.js";

const text = z.string().trim().max(800).refine((value) => !value.includes("\0"));
const choiceList = z.array(z.string().trim().min(1).max(80).refine((value) => !value.includes("\0"))).max(8);
const choices = text.transform((value) => value.split(";").map((entry) => entry.trim()).filter(Boolean)).pipe(choiceList);

export const liveFilters = z.strictObject({
  q: text.optional(),
  roles: choices.optional(),
  location: choices.optional(),
  workMode: choices.optional(),
  employmentType: choices.optional(),
  experience: z.enum(["", "entry", "experienced", "unspecified"]).optional(),
  postedSince: z.union([z.literal(""), z.iso.date()]).optional(),
});

export const storedLiveFilters = liveFilters.extend({
  roles: choiceList.optional(),
  location: choiceList.optional(),
  workMode: choiceList.optional(),
  employmentType: choiceList.optional(),
});

export type LiveFilters = z.output<typeof liveFilters>;
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

export async function filteredCampusJobs(db: Prisma.TransactionClient, userId: string, filters: LiveFilters, now = new Date()) {
  const { q, roles, location, workMode, employmentType, experience, postedSince } = filters;
  const and: Prisma.CampusJobWhereInput[] = [];
  if (q) {
    const skillMatches = await db.$queryRaw<Array<{ id: string }>>`
      SELECT j.id FROM campus_jobs j
      WHERE ((j.cell_id IS NULL AND j.provider IS NOT NULL) OR EXISTS (
        SELECT 1 FROM placement_memberships m
        WHERE m.cell_id = j.cell_id AND m.user_id = ${userId}::uuid AND m.role = 'student'
      ))
        AND j.status = 'published' AND (j.closing_date IS NULL OR j.closing_date >= ${utcDay(now).toISOString().slice(0, 10)}::date)
        AND EXISTS (SELECT 1 FROM unnest(j.required_skills || j.preferred_skills) AS skill
                    WHERE strpos(lower(skill), lower(${q})) > 0)
    `;
    and.push({ OR: [
      { title: { contains: escapeLike(q), mode: "insensitive" } },
      { company: { contains: escapeLike(q), mode: "insensitive" } },
      { id: { in: skillMatches.map(({ id }) => id) } },
    ] });
  }
  if (roles?.length) and.push({ OR: roles.map((role) => ({ title: { contains: escapeLike(role), mode: "insensitive" } })) });
  for (const [field, values] of [["location", location], ["workMode", workMode], ["employmentType", employmentType]] as const) {
    if (values?.length) and.push({ OR: values.map((value) => ({ [field]: { equals: value, mode: "insensitive" } })) });
  }
  if (experience === "entry") and.push({ minimumExperienceYears: 0 });
  if (experience === "experienced") and.push({ minimumExperienceYears: { gt: 0 } });
  if (experience === "unspecified") and.push({ minimumExperienceYears: null });
  if (postedSince) and.push({ postingDate: { gte: new Date(`${postedSince}T00:00:00Z`) } });
  const visible = campusJobWhere(userId, now);
  return { ...visible, duplicateOfId: null, AND: [...visible.AND, ...and] };
}
