import { EvidenceChip } from "./ui/evidence-chip";
import { SkillEvidenceChip } from "./skill-evidence-chip";
import { MatchEvidence } from "./match-evidence";
import { RadarChart } from "./ui/charts/radar-chart";
import { ScoreRing } from "./ui/score-ring";
import { GapList } from "./gap-list";
import type { GapGroup } from "./gap-list";

type Evidence = { id: string; name: string; details: string | null } & (
  { origin: "ai"; sourceExcerpt: string } | { origin: "candidate" }
);
type Weight = { baseWeight: number; applicableWeight: number; rawPoints: number; coverage: number | null };
type SkillComponent = Weight & {
  matched: number;
  total: number;
  requirements: Array<
    { name: string; status: "matched"; evidence: Evidence[] } |
    { name: string; status: "unevidenced"; reason: string }
  >;
};
type ExperienceComponent = Weight & {
  minimumYears: number | null;
  evidencedMonths: number;
  reason: string;
  evidence: Array<Evidence & { from: string; to: string }>;
};
type ReviewedOutcome = { name: string; status: "evidenced" | "unevidenced" | "ambiguous"; reason: string; excerpts: string[] };

import { AdzunaAttribution } from "../app/placement/live-job-source";

export type MatchResult = {
  resume: { id: string; fileName: string };
  job: { id: string; title: string; source: "private" | "sample" | "campus"; attribution?: string };
  scoringVersion: string;
  score: number | null;
  unroundedScore: number | null;
  message: string | null;
  applicableBaseWeight: number;
  rawPoints: number;
  gaps: GapGroup[];
  reviewedEvidence?: { education: ReviewedOutcome[]; keywords: ReviewedOutcome[] };
  components: { required: SkillComponent; preferred: SkillComponent; experience: ExperienceComponent };
};

function EvidenceDetail({ evidence }: { evidence: Evidence }) {
  return (
    <div className="mt-2 border-l-2 border-link pl-3 text-sm">
      <p className="font-medium">{evidence.name}</p>
      {evidence.origin === "ai" ? (
        <>
          <p className="text-ink-muted">AI-extracted source excerpt</p>
          <blockquote className="whitespace-pre-wrap wrap-anywhere">{evidence.sourceExcerpt}</blockquote>
        </>
      ) : (
        <>
          <p className="text-ink-muted">Candidate-entered evidence</p>
          {evidence.details && <p className="whitespace-pre-wrap wrap-anywhere">{evidence.details}</p>}
        </>
      )}
    </div>
  );
}

function SkillBreakdown({ title, component }: { title: string; component: SkillComponent }) {
  return (
    <section className="rounded-lg border border-border p-4" aria-label={`${title} breakdown`}>
      <h3 className="font-semibold">{title}</h3>
      {component.coverage === null ? (
        <p className="mt-1 text-sm text-ink-muted">No skills specified. This component is excluded.</p>
      ) : (
        <>
          <p className="mt-1 text-sm">{component.matched} of {component.total} matched</p>
          <p className="mt-1 text-sm">
            {component.baseWeight} × ({component.matched} / {component.total}) = {component.rawPoints} base points
          </p>
          <p className="mt-1 text-sm text-ink-muted">Applicable weight {component.applicableWeight}%</p>
          <ul className="mt-3 space-y-3">
            {component.requirements.map((requirement) => (
              <li key={requirement.name} className="border-t border-border pt-2 wrap-anywhere">
                <p className="font-medium">{requirement.name} · {requirement.status === "matched" ? "Matched" : "Unevidenced"}</p>
                {requirement.status === "matched" ? requirement.evidence.map((evidence) => (
                  <EvidenceDetail key={evidence.id} evidence={evidence} />
                )) : <p className="mt-1 text-sm text-ink-muted">{requirement.reason}</p>}
                <SkillEvidenceChip requirement={requirement} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ExperienceBreakdown({ component }: { component: ExperienceComponent }) {
  return (
    <section className="rounded-lg border border-border p-4" aria-label="Experience">
      <h3 className="font-semibold">Experience</h3>
      <p className="mt-1 text-sm">{component.reason}</p>
      {component.coverage !== null ? (
        <>
          <p className="mt-1 text-sm">
            {component.evidencedMonths} relevant months · {component.minimumYears} minimum years
          </p>
          <p className="mt-1 text-sm">
            {component.baseWeight} × min(({component.evidencedMonths} / 12) / {component.minimumYears}, 1) = {component.rawPoints} base points
          </p>
          <p className="mt-1 text-sm text-ink-muted">Applicable weight {component.applicableWeight}%</p>
          {!!component.evidence.length && (
            <ul className="mt-3 space-y-3">
              {component.evidence.map((evidence) => (
                <li key={evidence.id} className="border-t border-border pt-2">
                  <p className="text-sm">{evidence.from} to {evidence.to}</p>
                  <EvidenceDetail evidence={evidence} />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : <p className="mt-1 text-sm text-ink-muted">This component is excluded.</p>}
    </section>
  );
}

function CoverageBars({ components }: { components: MatchResult["components"] }) {
  return <dl className="grid flex-1 gap-3 sm:grid-cols-3">
    {([["Required skills", components.required], ["Preferred skills", components.preferred], ["Experience", components.experience]] as const)
      .map(([label, { coverage }]) => {
        const percent = coverage === null ? null : Math.round(coverage * 100);
        return <div key={label} className="min-w-0 rounded-xl border border-border bg-surface p-3">
          <dt className="text-sm font-semibold">{label}</dt>
          <dd className="mt-1 text-sm text-ink-muted">{percent === null ? "Excluded" : `${percent}% covered`}</dd>
          {percent !== null && <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted">
            <div className="h-full rounded-full bg-link" style={{ width: `${percent}%` }} />
          </div>}
        </div>;
      })}
  </dl>;
}

function ReviewedEvidence({ title, items }: { title: string; items: ReviewedOutcome[] }) {
  if (!items.length) return null;
  return <section aria-label={title} className="rounded-lg border border-border p-4">
    <h3 className="font-semibold">{title}</h3>
    <p className="text-sm text-ink-muted">Evidence for review. This breakdown adds no score points.</p>
    <ul className="mt-3 space-y-3">{items.map(({ name, status, reason, excerpts }) => <li key={name} className="wrap-anywhere">
      <p className="font-medium">{name} · {status === "ambiguous" ? "Review needed" : status === "evidenced" ? "Evidenced" : "Unevidenced"}</p>
      <p className="text-sm">{reason}</p>
      {excerpts.map((excerpt) => <blockquote key={excerpt} className="mt-1 border-l-2 border-link pl-3 text-sm">{excerpt}</blockquote>)}
      {title === "Keyword evidence" && <EvidenceChip subject={name}
        excerpts={excerpts.map((excerpt) => ({ source: "Reviewed resume evidence", excerpt }))}
        note={!excerpts.length ? "No supporting resume excerpt was returned for this keyword." : undefined} />}
    </li>)}</ul>
  </section>;
}

export function MatchResultView({ result, example = false }: { result: MatchResult; example?: boolean }) {
  const { required, preferred, experience } = result.components;
  const points = [required, preferred, experience].filter((component) => component.coverage !== null)
    .map(({ rawPoints }) => rawPoints);
  return (
    <section aria-label="Resume-to-job match" className="mt-8 space-y-4 border-t border-border pt-5">
      <div>
        <h2 className="text-2xl font-semibold">Resume-to-job match</h2>
        <p className="mt-1 text-sm text-ink-muted">{result.resume.fileName} · {result.job.title}{result.job.source === "sample" && " · Practice job"}{result.job.attribution && !result.job.attribution.startsWith("Adzuna:") && ` · ${result.job.attribution}`}</p>
        <AdzunaAttribution provider={result.job.attribution} />
        {result.score === null && <p className="mt-3 text-xl font-semibold">{result.message}</p>}
        <div className="my-4 flex flex-col items-start gap-4 rounded-2xl bg-surface-muted p-4 sm:flex-row sm:items-center">
          <ScoreRing score={result.score} label="Match score" />
          <CoverageBars components={result.components} />
        </div>
        {result.score !== null && (
          <RadarChart label="Match coverage by requirement group" axes={
            ([["Required skills", required], ["Preferred skills", preferred], ["Experience", experience]] as const)
              .map(([label, { coverage }]) => {
                const value = coverage === null ? null : Math.round(coverage * 100);
                return { label, value, display: value === null ? "Excluded" : `${value}% covered` };
              })
          } />
        )}
        {result.score !== null && (
          <p className="mt-2 text-sm" aria-label="Score calculation">
            ({points.join(" + ")}) / {result.applicableBaseWeight} × 100 = {result.unroundedScore}%
          </p>
        )}
        <p className="mt-1 text-sm text-ink-muted">Scoring policy {result.scoringVersion}</p>
      </div>
      {result.score !== null && (
        <section aria-label="Prioritized skill gaps" className="space-y-3 rounded-lg border border-border p-4">
          <h3 className="font-semibold">Prioritized skill gaps</h3>
          <GapList groups={result.gaps} resumeId={example ? undefined : result.resume.id} />
        </section>
      )}
      <MatchEvidence components={result.components} />
      <SkillBreakdown title="Required skills" component={required} />
      <SkillBreakdown title="Preferred skills" component={preferred} />
      <ExperienceBreakdown component={experience} />
      {result.reviewedEvidence && <>
        <ReviewedEvidence title="Education evidence" items={result.reviewedEvidence.education} />
        <ReviewedEvidence title="Keyword evidence" items={result.reviewedEvidence.keywords} />
      </>}
    </section>
  );
}
