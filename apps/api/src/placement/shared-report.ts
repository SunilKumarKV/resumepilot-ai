import { redactDetectedPhones } from "../resumes/readability.js";
import type { buildComparison } from "../matching/comparison.js";

type Snapshot = Awaited<ReturnType<typeof buildComparison>>["snapshot"];

function withoutContacts(value: string) {
  return redactDetectedPhones(value.normalize("NFKC").replace(/\p{Zs}/gu, " "))
    .replace(/(?:^|\n)\s*(?:email|phone|mobile|contact|address|linkedin)\s*:.*$/gim, "[contact removed]")
    .replace(/[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, "[contact removed]")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link removed]");
}

export const sharedReportFields = { jobTitle: true, createdAt: true, snapshot: true } as const;

export function sharedReport(report: { jobTitle: string; createdAt: Date; snapshot: unknown }) {
  const { result } = report.snapshot as Snapshot;
  const component = ({ rawPoints, baseWeight, applicableWeight }: typeof result.components.experience
    | typeof result.components.required) => ({ rawPoints, baseWeight, applicableWeight });
  return {
    jobTitle: withoutContacts(report.jobTitle),
    reportDate: report.createdAt,
    score: result.score,
    scoringVersion: result.scoringVersion,
    components: {
      required: { ...component(result.components.required), matched: result.components.required.matched, total: result.components.required.total },
      preferred: { ...component(result.components.preferred), matched: result.components.preferred.matched, total: result.components.preferred.total },
      experience: component(result.components.experience),
    },
    gaps: result.gaps.map(({ category, items }) => ({
      category,
      items: items.map(({ requirement, reason, nextStep }) => ({
        requirement: withoutContacts(requirement), reason: withoutContacts(reason), nextStep: withoutContacts(nextStep),
      })),
    })),
  };
}
