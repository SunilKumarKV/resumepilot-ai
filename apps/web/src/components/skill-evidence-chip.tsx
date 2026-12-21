import { EvidenceChip } from "./ui/evidence-chip";
import type { MatchResult } from "./match-result";

type Requirement = MatchResult["components"]["required"]["requirements"][number];

export function SkillEvidenceChip({ requirement }: { requirement: Requirement }) {
  if (requirement.status === "unevidenced") return <EvidenceChip subject={requirement.name}
    note="The match result contains no supporting resume excerpt for this job requirement." />;

  const excerpts = requirement.evidence.flatMap((evidence) => evidence.origin === "ai"
    ? [{ source: `Resume excerpt · AI extraction · ${evidence.name}`, excerpt: evidence.sourceExcerpt }]
    : []);
  return <EvidenceChip subject={requirement.name} excerpts={excerpts}
    note={excerpts.length === 0 ? "This match uses candidate-entered information. No source excerpt was returned." : undefined} />;
}
