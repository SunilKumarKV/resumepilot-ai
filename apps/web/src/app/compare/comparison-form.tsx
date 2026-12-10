"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, inputClass, linkClass, readError } from "../../components/form-feedback";
import { GapList } from "../../components/gap-list";
import type { GapGroup } from "../../components/gap-list";

export type ResumeOption = { id: string; fileName: string; createdAt: string };
export type JobOption = { id: string; title: string; company: string | null };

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
type Result = {
  resume: { fileName: string };
  job: { title: string; source: "private" | "sample" };
  scoringVersion: string;
  score: number | null;
  unroundedScore: number | null;
  message: string | null;
  applicableBaseWeight: number;
  rawPoints: number;
  gaps: GapGroup[];
  components: { required: SkillComponent; preferred: SkillComponent; experience: ExperienceComponent };
};

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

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

function ResultView({ result }: { result: Result }) {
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

function fetchComparison(resumeId: string, jobChoice: string, signal?: AbortSignal) {
  const [jobSource, jobId] = jobChoice.split(":");
  return fetch("/api/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resumeId, jobId, jobSource }),
    signal,
  }).catch(() => null);
}

export function ComparisonForm({ resumes, jobs, samples, initialResumeId, initialJobChoice }: {
  resumes: ResumeOption[]; jobs: JobOption[]; samples: JobOption[];
  initialResumeId: string; initialJobChoice: string;
}) {
  const router = useRouter();
  const [resumeId, setResumeId] = useState(initialResumeId);
  const [jobChoice, setJobChoice] = useState(initialJobChoice);
  const [loading, setLoading] = useState(Boolean(initialResumeId && initialJobChoice));
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  const finishComparison = useCallback(async (response: Response | null, signal?: AbortSignal) => {
    try {
      if (signal?.aborted) return;
      if (!response) throw new Error("Comparison request failed");
      if (response.status === 401) {
        if (!signal?.aborted) router.replace("/login");
      } else if (!response.ok) {
        const errorMessage = (await readError(response)).message;
        if (!signal?.aborted) setError(errorMessage);
      } else {
        const comparison = await response.json();
        if (!signal?.aborted) setResult(comparison);
      }
    } catch {
      if (!signal?.aborted) setError("The comparison could not be completed. Try again.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (!initialResumeId || !initialJobChoice) return;
    const controller = new AbortController();
    void fetchComparison(initialResumeId, initialJobChoice, controller.signal)
      .then((response) => finishComparison(response, controller.signal));
    return () => controller.abort();
  }, [initialResumeId, initialJobChoice, finishComparison]);

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    setError("");
    setLoading(true);
    await finishComparison(await fetchComparison(resumeId, jobChoice));
  }

  function changed(set: (value: string) => void, value: string) {
    set(value);
    setResult(null);
    setError("");
  }

  return (
    <>
      <form onSubmit={compare} aria-busy={loading}>
        <fieldset className="grid gap-4 sm:grid-cols-2" disabled={loading}>
          <div>
            <label className="font-medium" htmlFor="compare-resume">Resume</label>
            <select id="compare-resume" className={inputClass} required value={resumeId}
              onChange={(event) => changed(setResumeId, event.target.value)}>
              <option value="">Select a resume</option>
              {resumes.map((resume) => <option key={resume.id} value={resume.id}>
                {resume.fileName} · {date.format(new Date(resume.createdAt))}
              </option>)}
            </select>
            {resumes.length === 0 && <Link className={linkClass} href="/resumes">Upload a resume</Link>}
          </div>
          <div>
            <label className="font-medium" htmlFor="compare-job">Job</label>
            <select id="compare-job" className={inputClass} required value={jobChoice}
              onChange={(event) => changed(setJobChoice, event.target.value)}>
              <option value="">Select a job</option>
              {jobs.length > 0 && <optgroup label="Private jobs">
                {jobs.map((job) => <option value={`private:${job.id}`} key={job.id}>{job.title}{job.company && ` · ${job.company}`}</option>)}
              </optgroup>}
              {samples.length > 0 && <optgroup label="Sample jobs">
                {samples.map((job) => <option value={`sample:${job.id}`} key={job.id}>{job.title}</option>)}
              </optgroup>}
            </select>
            {jobs.length === 0 && samples.length === 0 && <Link className={linkClass} href="/jobs">Add a job description</Link>}
          </div>
        </fieldset>
        <button className={`${buttonClass} mt-4`} disabled={loading || !jobChoice || !resumeId} type="submit">
          {loading ? "Comparing…" : "Compare"}
        </button>
      </form>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-red-800">{error}</p>}
      {result && <ResultView result={result} />}
    </>
  );
}
