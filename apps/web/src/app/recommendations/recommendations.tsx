"use client";

import { EmptyState } from "../../components/ui/empty-state";

import { expireSession } from "../../lib/session-feedback";

import { WorkspaceLink } from "../../components/workspace-link";
import { useEffect, useRef, useState } from "react";
import { inputClass, linkClass, readError } from "../../components/form-feedback";
import { GapList } from "../../components/gap-list";
import type { GapGroup } from "../../components/gap-list";
import type { ResumeOption } from "../compare/comparison-form";

type Recommendation = {
  id: string;
  title: string;
  company: string | null;
  sample: true;
  score: number;
  requiredCoverage: { matched: number; total: number };
  strongestMatches: string[];
  priorityGaps: GapGroup[];
};

type State =
  | { type: "idle" | "loading" | "profile_missing" | "no_scorable_jobs" }
  | { type: "ranked"; matches: Recommendation[] }
  | { type: "error"; message: string };
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function Recommendations({ resumes }: { resumes: ResumeOption[] }) {
  const active = useRef<AbortController | null>(null);
  const [resumeId, setResumeId] = useState("");
  const [state, setState] = useState<State>({ type: "idle" });

  useEffect(() => () => active.current?.abort(), []);

  async function select(id: string) {
    setResumeId(id);
    active.current?.abort();
    if (!id) {
      setState({ type: "idle" });
      return;
    }

    const controller = new AbortController();
    active.current = controller;
    setState({ type: "loading" });
    try {
      const response = await fetch("/api/recommendations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeId: id }), signal: controller.signal,
      });

      if (response.status === 401) {
        if (!controller.signal.aborted) expireSession();
        return;
      }

      let next: State;
      if (response.status === 422) {
        const error = await response.json();
        next = error.code === "resume_profile_missing"
          ? { type: "profile_missing" } : { type: "error", message: error.message };
      } else if (!response.ok) {
        next = { type: "error", message: (await readError(response)).message };
      } else {
        const result = await response.json();
        next = result.status === "no_scorable_jobs"
          ? { type: "no_scorable_jobs" } : { type: "ranked", matches: result.matches };
      }

      if (!controller.signal.aborted) setState(next);
    } catch {
      if (!controller.signal.aborted) setState({ type: "error", message: "Recommendations could not be loaded. Try again." });
    }
  }

  if (!resumes.length) {
    return (
      <EmptyState message="Upload a resume to see recommendations." action={{ label: "Upload a resume", href: "/resumes" }} />
    );
  }

  return (
    <>
      <div className="max-w-lg">
        <label htmlFor="recommendation-resume" className="font-medium">Resume</label>
        <select id="recommendation-resume" className={inputClass} value={resumeId}
          onChange={(event) => void select(event.target.value)}>
          <option value="">Select a resume</option>
          {resumes.map(({ id, fileName, createdAt }) => (
            <option key={id} value={id}>{fileName} · {date.format(new Date(createdAt))}</option>
          ))}
        </select>
      </div>

      {state.type === "loading" && <p role="status" className="mt-5">Ranking sample jobs…</p>}
      {state.type === "profile_missing" && (
        <EmptyState message="This resume has no structured profile yet." action={{ label: "Open resume analysis", href: `/resumes?resumeId=${resumeId}#resume-analysis` }} />
      )}
      {state.type === "no_scorable_jobs" && (
        <EmptyState message="The sample catalog has no jobs with enough requirements to score." action={{ label: "Browse jobs", href: "/jobs" }} />
      )}
      {state.type === "error" && (
        <div className="mt-5">
          <p role="alert" className="text-danger">{state.message}</p>
          <button type="button" className={linkClass} onClick={() => void select(resumeId)}>Retry</button>
        </div>
      )}
      {state.type === "ranked" && (
        <ol aria-label="Ranked sample jobs" className="mt-6 space-y-4">
          {state.matches.map((match) => (
            <li key={match.id} className="rounded-lg border border-border p-4 sm:p-5">
              <article aria-label={match.title}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase text-link">Sample listing</p>
                    <h2 data-shared-source={`job:sample:${match.id}`} className="mt-1 text-xl font-semibold">{match.title}</h2>
                    {match.company && <p className="text-sm text-ink-muted">{match.company}</p>}
                  </div>
                  <p className="text-2xl font-semibold text-link">{match.score}%</p>
                </div>
                <p className="mt-3 text-sm">
                  {match.requiredCoverage.total
                    ? `${match.requiredCoverage.matched} of ${match.requiredCoverage.total} required skills matched`
                    : "No required skills specified."}
                </p>
                <div className="mt-4 space-y-2">
                  <h3 className="font-semibold">Strongest matches</h3>
                  <p className="text-sm text-ink-muted">{match.strongestMatches.join(", ") || "No matching requirements evidenced."}</p>
                </div>
                <div className="mt-4 space-y-2">
                  <h3 className="font-semibold">Highest-priority gaps</h3>
                  <GapList groups={match.priorityGaps} resumeId={resumeId} />
                </div>
                <WorkspaceLink sharedKey={`job:sample:${match.id}`} href={`/compare?resumeId=${resumeId}&jobId=${match.id}&jobSource=sample`}
                  className={`${linkClass} mt-4 inline-block`} aria-label={`Compare ${match.title}`}>
                  Open comparison
                </WorkspaceLink>
              </article>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
