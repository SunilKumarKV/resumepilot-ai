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
export type MatchResult = {
  resume: { id: string; fileName: string };
  job: { id: string; title: string; source: "private" | "sample" | "campus" };
  scoringVersion: string;
  score: number | null;
  unroundedScore: number | null;
  message: string | null;
  applicableBaseWeight: number;
  rawPoints: number;
  gaps: GapGroup[];
  components: { required: SkillComponent; preferred: SkillComponent; experience: ExperienceComponent };
};

function EvidenceDetail({ evidence }: { evidence: Evidence }) {
  return (
    <div className="mt-2 border-l-2 border-teal-700 pl-3 text-sm">
      <p className="font-medium">{evidence.name}</p>
      {evidence.origin === "ai" ? (
        <>
          <p className="text-slate-600">AI-extracted source excerpt</p>
          <blockquote className="whitespace-pre-wrap wrap-anywhere">{evidence.sourceExcerpt}</blockquote>
        </>
      ) : (
        <>
          <p className="text-slate-600">Candidate-entered evidence</p>
          {evidence.details && <p className="whitespace-pre-wrap wrap-anywhere">{evidence.details}</p>}
        </>
      )}
    </div>
  );
}

function SkillBreakdown({ title, component }: { title: string; component: SkillComponent }) {
  return (
    <section className="rounded-lg border border-stone-200 p-4" aria-label={title}>
      <h3 className="font-semibold">{title}</h3>
      {component.coverage === null ? (
        <p className="mt-1 text-sm text-slate-600">No skills specified. This component is excluded.</p>
      ) : (
        <>
          <p className="mt-1 text-sm">{component.matched} of {component.total} matched</p>
          <p className="mt-1 text-sm">
            {component.baseWeight} × ({component.matched} / {component.total}) = {component.rawPoints} base points
          </p>
          <p className="mt-1 text-sm text-slate-600">Applicable weight {component.applicableWeight}%</p>
          <ul className="mt-3 space-y-3">
            {component.requirements.map((requirement) => (
              <li key={requirement.name} className="border-t border-stone-200 pt-2 wrap-anywhere">
                <p className="font-medium">{requirement.name} · {requirement.status === "matched" ? "Matched" : "Unevidenced"}</p>
                {requirement.status === "matched" ? requirement.evidence.map((evidence) => (
                  <EvidenceDetail key={evidence.id} evidence={evidence} />
                )) : <p className="mt-1 text-sm text-slate-700">{requirement.reason}</p>}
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
    <section className="rounded-lg border border-stone-200 p-4" aria-label="Experience">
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
          <p className="mt-1 text-sm text-slate-600">Applicable weight {component.applicableWeight}%</p>
          {!!component.evidence.length && (
            <ul className="mt-3 space-y-3">
              {component.evidence.map((evidence) => (
                <li key={evidence.id} className="border-t border-stone-200 pt-2">
                  <p className="text-sm">{evidence.from} to {evidence.to}</p>
                  <EvidenceDetail evidence={evidence} />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : <p className="mt-1 text-sm text-slate-600">This component is excluded.</p>}
    </section>
  );
}

export function MatchResultView({ result }: { result: MatchResult }) {
  const { required, preferred, experience } = result.components;
  const points = [required, preferred, experience].filter((component) => component.coverage !== null)
    .map(({ rawPoints }) => rawPoints);
  return (
    <section aria-label="Resume-to-job match" className="mt-8 space-y-4 border-t border-stone-200 pt-5">
      <div>
        <h2 className="text-2xl font-semibold">Resume-to-job match</h2>
        <p className="mt-1 text-sm text-slate-600">{result.resume.fileName} · {result.job.title}{result.job.source === "sample" && " (sample)"}</p>
        <p className="mt-3 text-3xl font-semibold text-teal-800">{result.score === null ? result.message : `${result.score}%`}</p>
        {result.score !== null && (
          <p className="mt-2 text-sm" aria-label="Score calculation">
            ({points.join(" + ")}) / {result.applicableBaseWeight} × 100 = {result.unroundedScore}%
          </p>
        )}
        <p className="mt-1 text-sm text-slate-600">Scoring policy {result.scoringVersion}</p>
      </div>
      {result.score !== null && (
        <section aria-label="Prioritized skill gaps" className="space-y-3 rounded-lg border border-stone-200 p-4">
          <h3 className="font-semibold">Prioritized skill gaps</h3>
          <GapList groups={result.gaps} />
        </section>
      )}
      <SkillBreakdown title="Required skills" component={required} />
      <SkillBreakdown title="Preferred skills" component={preferred} />
      <ExperienceBreakdown component={experience} />
    </section>
  );
}
