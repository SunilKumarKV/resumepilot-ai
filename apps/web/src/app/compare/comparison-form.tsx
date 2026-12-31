"use client";

import { EmptyState } from "../../components/ui/empty-state";

import { expireSession } from "../../lib/session-feedback";

import Link from "next/link";
import { ProgressStages } from "../../components/ui/progress-stages";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useFormValidation } from "../../components/ui/use-form-validation";
import { FieldError, fieldFeedback, buttonClass, inputClass, linkClass, readError } from "../../components/form-feedback";
import { rememberResume } from "../../lib/resume-card-state";
import { rememberComparison } from "../../lib/onboarding-progress";
import { MatchResultView } from "../../components/match-result";
import type { MatchResult } from "../../components/match-result";
import { TrackApplication } from "../../components/track-application";
import { SaveAnalysis } from "./save-analysis";

import { SemanticRelevance } from "./semantic-relevance";

export type ResumeOption = { id: string; fileName: string; createdAt: string; sourceResumeId?: string | null };
export type JobOption = { id: string; title: string; company: string | null; practice?: boolean };

import { AdzunaAttribution, JobPostingLinks, ListingCheck, providerLabel, type ListingFreshness, type JobAlternate, type JobOrigin } from "../placement/live-job-source";

export type CampusJobOption = JobOption & JobOrigin & { freshness?: ListingFreshness; lastCheckedAt?: string | null; applicationUrl: string | null; cell: { id: string; name: string } | null; sourceKind?: "campus" | "provider" | "practice"; alternates?: JobAlternate[] };

type Result = MatchResult & { comparisonToken: string };

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function fetchComparison(resumeId: string, jobChoice: string, signal?: AbortSignal) {
  const [jobSource, jobId] = jobChoice.split(":");
  return fetch("/api/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resumeId, jobId, jobSource }),
    signal,
  }).catch(() => null);
}

const compareStages = ["Reading job requirements", "Scoring match"] as const;

export function ComparisonForm({ resumes, jobs, samples, campusJobs, initialResumeId, initialJobChoice }: {
  resumes: ResumeOption[]; jobs: JobOption[]; samples: JobOption[]; campusJobs: CampusJobOption[];
  initialResumeId: string; initialJobChoice: string;
}) {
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
        if (!signal?.aborted) expireSession();
      } else if (!response.ok) {
        const errorMessage = (await readError(response)).message;
        if (!signal?.aborted) setError(errorMessage);
      } else {
        const comparison = await response.json();
        if (!signal?.aborted) {
          rememberResume(comparison.resume.id);
          setResult(comparison);
          void rememberComparison();
        }
      }
    } catch {
      if (!signal?.aborted) setError("The comparison could not be completed. Try again.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialResumeId || !initialJobChoice) return;
    const controller = new AbortController();
    void fetchComparison(initialResumeId, initialJobChoice, controller.signal)
      .then((response) => finishComparison(response, controller.signal));
    return () => controller.abort();
  }, [initialResumeId, initialJobChoice, finishComparison]);

  const validation = useFormValidation();
  const fieldErrors = { message: "", fields: validation.fields };

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validate(event.currentTarget)) return;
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

  const [source, jobId] = jobChoice.split(":");
  const selectedLive = source === "campus" ? campusJobs.find(({ id }) => id === jobId) : undefined;

  return (
    <>
      <form {...validation.formProps} onSubmit={compare} aria-busy={loading}>
        <fieldset className="grid gap-4 sm:grid-cols-2" disabled={loading}>
          <div>
            <label className="font-medium" htmlFor="compare-resume">Resume</label>
            <select id="compare-resume" {...fieldFeedback("compare-resume", fieldErrors)} className={inputClass} required value={resumeId}
              onChange={(event) => changed(setResumeId, event.target.value)}>
              <option value="">Select a resume</option>
              {resumes.map((resume) => <option key={resume.id} value={resume.id}>
                {resume.fileName}{resume.sourceResumeId ? " · Draft profile revision" : ""} · {date.format(new Date(resume.createdAt))}
              </option>)}
            </select>
            <FieldError name="compare-resume" error={validation.fields["compare-resume"]} />
            {resumes.length === 0 && <EmptyState message="Upload a resume to start comparing." action={{ label: "Upload a resume", href: "/resumes" }} />}
          </div>
          <div>
            <label className="font-medium" htmlFor="compare-job">Job</label>
            <select id="compare-job" data-shared-destination={jobChoice ? `job:${jobChoice}` : undefined} {...fieldFeedback("compare-job", fieldErrors)} className={inputClass} required value={jobChoice}
              onChange={(event) => changed(setJobChoice, event.target.value)}>
              <option value="">Select a job</option>
              {jobs.length > 0 && <optgroup label="Private jobs">
                {jobs.map((job) => <option value={`private:${job.id}`} key={job.id}>{job.title}{job.company && ` · ${job.company}`}{job.practice && " · Practice copy"}</option>)}
              </optgroup>}
              {samples.length > 0 && <optgroup label="Practice examples">
                {samples.map((job) => <option value={`sample:${job.id}`} key={job.id}>{job.title}</option>)}
              </optgroup>}
              {campusJobs.length > 0 && <optgroup label="Live jobs">
                {campusJobs.map((job) => <option value={`campus:${job.id}`} key={job.id}>{job.title} · {job.sourceKind === "practice" ? "Practice job" : job.cell?.name ?? providerLabel(job)}</option>)}
              </optgroup>}
            </select>
            <FieldError name="compare-job" error={validation.fields["compare-job"]} />
            {jobs.length === 0 && samples.length === 0 && campusJobs.length === 0 && <EmptyState message="Add a job before comparing." action={{ label: "Add a job description", href: "/jobs" }} />}
          </div>
        </fieldset>
        <div className="mobile-action-bar mt-4">
        <button className={buttonClass} disabled={loading || !jobChoice || !resumeId} type="submit">
          {loading ? "Comparing…" : "Compare"}
        </button>
        {resumeId && jobChoice && (
          <Link className={`${linkClass} ml-4 inline-block`}
            href={`/interview-practice?${new URLSearchParams({
              resumeId, jobSource: jobChoice.split(":")[0], jobId: jobChoice.split(":")[1],
            })}`}>Start Interview Practice</Link>
        )}
        </div>
      </form>
      {loading && <ProgressStages stages={compareStages} />}
      {selectedLive && <div className="mt-3 flex flex-wrap items-center gap-x-3">
        <AdzunaAttribution provider={selectedLive.provider} />
        <ListingCheck {...selectedLive} />
        <JobPostingLinks {...selectedLive} />
      </div>}
      {jobId && (source === "sample" || source === "private" || source === "campus") && (
        <TrackApplication key={jobChoice} jobId={jobId} jobSource={source} />
      )}
      {error && <p role="alert" className="mt-4 text-sm font-medium text-danger">{error}</p>}
      {result && (
        <>
          <Link className={linkClass} href={`/compare/workspace?${new URLSearchParams({
            mode: "versions", resumeId: result.resume.id, jobId: result.job.id, jobSource: result.job.source,
          })}`}>Rank versions or tailor this resume</Link>
          <MatchResultView result={result} />
          <Link className={`${linkClass} my-3 inline-block`} href={`/preparation?${new URLSearchParams({
            resumeId: result.resume.id, jobId: result.job.id, jobSource: result.job.source,
          })}`}>Prepare for this match</Link>
          {result.job.source === "campus" && <SemanticRelevance key={`${result.resume.id}:${result.job.id}`}
            resumeId={result.resume.id} jobId={result.job.id} />}
          <SaveAnalysis key={result.comparisonToken} result={result} onChanged={(updated, message) => {
            setResult((current) => current?.comparisonToken === result.comparisonToken ? updated : current);
            setError(message);
          }} />
        </>
      )}
    </>
  );
}
