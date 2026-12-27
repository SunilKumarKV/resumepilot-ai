import type { EffectiveProfile } from "../analysis/schema.js";
import { explainGaps } from "./gaps.js";
import type { GapGroup } from "./gaps.js";
import { scoreMatch } from "./score.js";

type CatalogListing = Parameters<typeof scoreMatch>[1] & { id: string; company: string | null };

const highlightLimit = 3;

function topGaps(groups: GapGroup[]): GapGroup[] {
  let available = highlightLimit;
  return groups.flatMap(({ category, items }) => {
    const selected = items.slice(0, available);
    available -= selected.length;
    return selected.length ? [{ category, items: selected }] : [];
  });
}

export function scoreListings<T extends CatalogListing>(profile: EffectiveProfile, catalog: T[]) {
  return catalog.flatMap((listing) => {
    const match = scoreMatch(profile, listing);
    if (match.score === null || match.unroundedScore === null) return [];

    const { required, experience, preferred } = match.components;
    const strongestMatches = [
      ...required.requirements.filter(({ status }) => status === "matched").map(({ name }) => name),
      ...(experience.evidencedMonths > 0
        ? [`${experience.evidencedMonths} relevant ${experience.evidencedMonths === 1 ? "month" : "months"} documented`]
        : []),
      ...preferred.requirements.filter(({ status }) => status === "matched").map(({ name }) => name),
    ].slice(0, highlightLimit);

    return [{
      id: listing.id,
      title: listing.title,
      company: listing.company,
      listing,
      score: match.score,
      unroundedScore: match.unroundedScore,
      scoringVersion: match.scoringVersion,
      requiredCoverage: { matched: required.matched, total: required.total },
      strongestMatches,
      priorityGaps: topGaps(explainGaps(match)),
    }];
  });
}

export function rankCatalog(profile: EffectiveProfile, catalog: CatalogListing[]) {
  return scoreListings(profile, catalog).map(({ listing, ...match }) => ({ ...match, id: listing.id, sample: true as const, sourceKind: "practice" as const })).sort((left, right) =>
    right.unroundedScore - left.unroundedScore || (left.id < right.id ? -1 : Number(left.id > right.id)),
  );
}
