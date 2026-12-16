"use client";

import { expireSession } from "../../lib/session-feedback";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { EmptyState } from "../../components/ui/empty-state";
import { inputClass, linkClass, readError } from "../../components/form-feedback";
import type { ResumeOption } from "../compare/comparison-form";

const stages = { to_apply: "To Apply", applied: "Applied", interview: "Interview", closed: "Closed" } as const;
type Stage = keyof typeof stages;
type Application = {
  id: string; jobTitle: string; company: string | null; sample: boolean; stage: Stage; campusName: string | null;
  liveListing: { availability: "open" | "closed"; closingDate: string | null; applicationUrl: string | null } | null;
  resumeSelected: boolean; resume: ResumeOption | null;
};
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function ApplicationTracker({ initial, resumes, reviewed, initialSource }: { initial: Application[]; resumes: ResumeOption[]; reviewed: { id: string }[]; initialSource: "all" | "practice" }) {
  const [applications, setApplications] = useState(initial);
  const [visibleApplications, previewStage] = useOptimistic(applications, (items, update: { id: string; stage: Stage }) =>
    items.map((item) => item.id === update.id ? { ...item, stage: update.stage } : item));
  const [changing, startChange] = useTransition();
  const [source, setSource] = useState<"all" | "live" | "practice">(initialSource);
  const [filter, setFilter] = useState<Stage | "all">("all");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function change(id: string, patch?: { stage?: Stage; resumeId?: string | null }) {
    if (pending || changing) return;
    if (!patch && !window.confirm("Delete this application from your tracker?")) return;
    setPending(id);
    setError("");
    setNotice("");
    startChange(async () => {
      if (patch?.stage) previewStage({ id, stage: patch.stage });
      try {
        const response = await fetch(`/api/applications/${id}`, patch ? {
          method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
        } : { method: "DELETE" });
        if (response.status === 401) expireSession();
        else if (!response.ok) {
          const { message } = await readError(response);
          setError(message);
          toast.error(message);
        } else if (patch) {
          const updated: Application = await response.json();
          setApplications((current) => current.map((item) => item.id === id ? updated : item));
          setNotice("Application updated.");
          toast.success(patch.stage ? "Application stage saved." : "Resume selection saved.");
        } else {
          setApplications((current) => current.filter((item) => item.id !== id));
          toast.success("Application deleted.");
        }
      } catch {
        toast.error("The application could not be changed. Try again.");
      } finally {
        setPending("");
      }
    });
  }

  const shown = visibleApplications.filter(({ stage, sample }) => (filter === "all" || stage === filter) &&
    (source === "all" || (source === "practice" ? sample : !sample)));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <label className="block font-medium" htmlFor="application-filter">Filter by stage</label>
          <select className={inputClass} id="application-filter" value={filter} onChange={(event) => setFilter(event.target.value as Stage | "all")}>
            <option value="all">All stages</option>
            {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-medium" htmlFor="application-source">Filter by source</label>
          <select id="application-source" className={inputClass} value={source}
            onChange={(event) => setSource(event.target.value as typeof source)}>
            <option value="all">All sources</option>
            <option value="live">Live applications</option>
            <option value="practice">Practice applications</option>
          </select>
        </div>
        <Link className={linkClass} href="/jobs">Browse Jobs</Link>
      </div>
      {notice && <p role="status" className="mt-3 text-link">{notice}</p>}
      {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
      {shown.length === 0 && <EmptyState
        message={applications.length === 0 ? "Track a job to see it here." : source === "all" ? "No applications at this stage." : "No applications match these filters."}
        action={applications.length === 0 ? { label: "Browse jobs", href: "/jobs" } : {
          label: "Clear filters", onClick: () => { setFilter("all"); setSource("all"); },
        }} />}
      <ul className="mt-5 space-y-4">
        {shown.map((item) => (
          <li key={item.id} id={`application-${item.id}`} className="rounded-lg border border-border-strong p-4 target:border-link">
            <h2 className="text-lg font-semibold">{item.jobTitle}</h2>
            <p className="text-sm text-ink-muted">
              {[item.company, item.sample ? "Sample job · demo entry" : item.campusName ? `Campus · ${item.campusName}` : "Private job description"].filter(Boolean).join(" · ")}
            </p>
            {item.campusName && <p className="mt-2 text-sm">
              {item.liveListing ? `Listing ${item.liveListing.availability}` : "Current listing unavailable"}
              {item.liveListing?.closingDate && ` · Closes ${item.liveListing.closingDate.slice(0, 10)} UTC`}
            </p>}
            {item.liveListing?.applicationUrl && <a className={linkClass} href={item.liveListing.applicationUrl}
              target="_blank" rel="noopener noreferrer">Apply on source</a>}
            <fieldset disabled={Boolean(pending) || changing} aria-busy={pending === item.id} className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-medium" htmlFor={`stage-${item.id}`}>Stage</label>
                <select className={inputClass} id={`stage-${item.id}`} value={item.stage}
                  onChange={(event) => void change(item.id, { stage: event.target.value as Stage })}>
                  {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium" htmlFor={`resume-${item.id}`}>Resume version</label>
                <select className={inputClass} id={`resume-${item.id}`} value={item.resume?.id ?? (item.resumeSelected ? "unavailable" : "")}
                  onChange={(event) => void change(item.id, { resumeId: event.target.value || null })}>
                  {item.resumeSelected && !item.resume && <option value="unavailable" disabled>Resume unavailable</option>}
                  <option value="">No resume selected</option>
                  {resumes.filter(({ id }) => !item.campusName || id === item.resume?.id || reviewed.some((resume) => resume.id === id))
                    .map(({ id, fileName, createdAt, sourceResumeId }) => <option key={id} value={id}>
                    {fileName}{sourceResumeId ? " · Draft profile revision" : ""} · {date.format(new Date(createdAt))} UTC
                  </option>)}
                </select>
              </div>
            </fieldset>
            {item.campusName && item.stage === "to_apply" && <button type="button" className={`${linkClass} mr-4`}
              disabled={Boolean(pending) || changing} onClick={() => void change(item.id, { stage: "applied" })}>Mark as Applied</button>}
            <button type="button" disabled={Boolean(pending) || changing} className="mt-4 font-semibold text-danger hover:underline"
              onClick={() => void change(item.id)}>Delete application</button>
          </li>
        ))}
      </ul>
    </>
  );
}
