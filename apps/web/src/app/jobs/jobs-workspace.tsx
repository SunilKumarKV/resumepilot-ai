"use client";

import { WorkspaceLink } from "../../components/workspace-link";
import { expireSession } from "../../lib/session-feedback";

import { useOptimistic, useState, useTransition } from "react";
import { buttonClass, linkClass, readError } from "../../components/form-feedback";
import type { FormError } from "../../components/form-feedback";
import { toast } from "sonner";
import { EmptyState } from "../../components/ui/empty-state";
import { Tabs } from "../../components/ui/tabs";
import { TrackApplication } from "../../components/track-application";
import { RetryPanel } from "../../components/retry-panel";
import { JobUrlImport } from "./job-url-import";
import { experienceLabel, JobForm } from "./job-form";
import type { Job, JobFields, JobListing } from "./job-form";

type View = { type: "new"; draft?: JobFields } | { type: "edit"; job: Job } | { type: "samples" } | { type: "sample"; job: Job };

export function JobsWorkspace({ initialJobs, samples, initialJob, initialSample }: { initialJobs: JobListing[] | null; samples: JobListing[]; initialJob?: Job; initialSample?: boolean }) {
  const [localJobs, setJobs] = useState<JobListing[] | null>(null);
  const jobs = localJobs ?? initialJobs ?? [];
  const [shownJobs, hideJob] = useOptimistic(jobs, (items, id: string) => items.filter((item) => item.id !== id));
  const [deleting, startDelete] = useTransition();
  const [selectedView, setView] = useState<View | null>();
  const view = selectedView === undefined && initialJob ? { type: initialSample ? "sample" as const : "edit" as const, job: initialJob } : selectedView;
  const [pending, setPending] = useState<"load" | "save" | "copy" | null>(null);
  const [error, setError] = useState<FormError | null>(null);
  const [retryJob, setRetryJob] = useState<{ id: string; sample: boolean } | null>(null);
  const [notice, setNotice] = useState("");
  const [intakeTab, setIntakeTab] = useState("paste");

  function show(next: View | null) {
    setView(next);
    setRetryJob(null);
    setError(null);
    setNotice("");
    setIntakeTab("paste");
  }

  async function run(operation: NonNullable<typeof pending>, action: () => Promise<void>) {
    setPending(operation);
    setError(null);
    setNotice("");
    try {
      await action();
    } catch {
      const message = "The request could not be completed. Try again.";
      setError({ message });
      if (operation !== "load") toast.error(message);
    } finally {
      setPending(null);
    }
  }

  async function checked(response: Response): Promise<boolean> {
    if (response.status === 401) expireSession();
    else if (!response.ok) setError(await readError(response));
    return response.ok;
  }

  async function load(id: string, sample = false) {
    setRetryJob({ id, sample });
    await run("load", async () => {
      const response = await fetch(`/api/${sample ? "job-catalog" : "jobs"}/${id}`, { cache: "no-store" });
      if (response.status === 401) { expireSession(); return; }
      if (response.status === 404) {
        setRetryJob(null);
        setError({ message: "This saved job is no longer available." });
        return;
      }
      if (!response.ok) { setError({ message: "The saved job could not be opened." }); return; }
      setRetryJob(null);
      const job: Job = await response.json();
      setView({ type: sample ? "sample" : "edit", job });
    });
  }

  function saved(job: Job, message: string) {
    setJobs((current) => [job, ...(current ?? jobs).filter(({ id }) => id !== job.id)]);
    setView({ type: "edit", job });
    setNotice(message);
    toast.success(message);
  }

  async function save(fields: JobFields) {
    setRetryJob(null);
    const id = view?.type === "edit" ? view.job.id : null;
    await run("save", async () => {
      const response = await fetch(id ? `/api/jobs/${id}` : "/api/jobs", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      if (await checked(response)) saved(await response.json(), "Job description saved.");
    });
  }

  async function copy(id: string) {
    await run("copy", async () => {
      const response = await fetch(`/api/job-catalog/${id}/copy`, { method: "POST" });
      if (await checked(response)) saved(await response.json(), "Private copy created. You can edit it below.");
      else if (response.status !== 401) toast.error("The job description could not be copied.");
    });
  }

  function remove(id: string) {
    if (!window.confirm("Delete this saved job description?")) return;
    startDelete(async () => {
      hideJob(id);
      try {
        const response = await fetch(`/api/jobs/${id}`, { method: "DELETE" });
        if (response.status === 401) return expireSession();
        if (!response.ok) {
          toast.error((await readError(response)).message);
          return;
        }
        setJobs((current) => (current ?? jobs).filter((job) => job.id !== id));
        if (view?.type === "edit" && view.job.id === id) setView(null);
        toast.success("Job description deleted.");
      } catch {
        toast.error("The job description could not be deleted. Try again.");
      }
    });
  }

  const busy = pending !== null || deleting;
  const editing = view?.type === "new" || view?.type === "edit";
  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" disabled={busy} className={buttonClass} onClick={() => show({ type: "new" })}>
          Add a job
        </button>
        {samples.length > 0 && <button type="button" disabled={busy} className={linkClass} onClick={() => show({ type: "samples" })}>
          Browse sample roles
        </button>}
      </div>

      {notice && <p role="status" className="mt-4 text-sm font-medium text-link">{notice}</p>}
      {pending === "load" && <p role="status" className="mt-4 text-sm">Loading job description…</p>}
      {error && (!editing || retryJob) && <div className="mt-4">
        <p role="alert" className="text-sm font-medium text-danger">{error.message}</p>
        {retryJob && <button type="button" className={`${linkClass} min-h-11`} disabled={busy}
          onClick={() => void load(retryJob.id, retryJob.sample)}>Retry opening job</button>}
      </div>}
      {view?.type === "edit" && <>
        <WorkspaceLink prefetch className={linkClass} sharedKey={`job:private:${view.job.id}`} href={`/compare?jobId=${encodeURIComponent(view.job.id)}&jobSource=private`}>Compare this job</WorkspaceLink>
        <WorkspaceLink className={`${linkClass} ml-3`} href={`/interview-practice?jobId=${encodeURIComponent(view.job.id)}&jobSource=private`}>Generate interview practice</WorkspaceLink>
        {view.job.originalUrl && <a className={`${linkClass} ml-3`} href={view.job.originalUrl}
          target="_blank" rel="noopener noreferrer nofollow">Open original posting</a>}
        <TrackApplication key={view.job.id} jobId={view.job.id} jobSource="private" />
      </>}
      {editing && (view.type === "new" && !view.draft ? (
        <Tabs label="Add a job" selectedValue={intakeTab} onSelect={setIntakeTab} items={[
          { value: "paste", label: "Paste description", content: <JobForm
            saving={busy} error={retryJob ? null : error} onSave={save} onClose={() => show(null)} /> },
          { value: "link", label: "From a link", content: <JobUrlImport
            onReview={(draft) => show({ type: "new", draft })}
            onPaste={() => setIntakeTab("paste")} /> },
        ]} />
      ) : (
        <div>
          {view.type === "new" && <p role="status" className="mt-3">Review the imported details before saving privately.</p>}
          <JobForm key={view.type === "edit" ? `${view.job.id}:${view.job.updatedAt}` : "import-review"}
            job={view.type === "edit" ? view.job : undefined} draftFields={view.type === "new" ? view.draft : undefined}
            saving={busy} error={retryJob ? null : error} onSave={save} onClose={() => show(null)} />
        </div>
      ))}

      {(view?.type === "samples" || view?.type === "sample") && (
        <section aria-labelledby="catalog-title" className="mt-6">
          <h2 id="catalog-title" className="text-xl font-semibold">Practice jobs</h2>
          {samples.length === 0 && <p className="mt-2 text-sm text-ink-muted">No sample roles are available yet.</p>}
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {samples.map((sample) => (
              <li key={sample.id} data-list-card="" className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase text-link">Practice job</p>
                <button type="button" disabled={busy} className={`${linkClass} mt-1 text-left`}
                  onClick={() => void load(sample.id, true)}>{sample.title}</button>
                <p className="text-sm text-ink-muted">{sample.location}</p>
              </li>
            ))}
          </ul>
          {view.type === "sample" && (
            <section aria-labelledby="sample-title" className="mt-5 rounded-lg border border-border-strong p-4">
              <p className="text-xs font-semibold uppercase text-link">Practice job</p>
              <h3 id="sample-title" className="mt-1 text-lg font-semibold">{view.job.title}</h3>
              <p className="mt-1 text-sm text-ink-muted">
                {[view.job.company, view.job.location].filter(Boolean).join(" · ")}
              </p>
              <div className="mt-3 grid gap-4 md:grid-cols-2">
                <p className="whitespace-pre-wrap wrap-anywhere text-sm">{view.job.description}</p>
                <dl className="space-y-2 text-sm">
                  <div><dt className="font-semibold">Required skills</dt><dd>{view.job.requiredSkills.join(", ") || "Unspecified"}</dd></div>
                  <div><dt className="font-semibold">Preferred skills</dt><dd>{view.job.preferredSkills.join(", ") || "Unspecified"}</dd></div>
                  <div><dt className="font-semibold">Experience</dt><dd>{experienceLabel(view.job.minimumExperienceYears)}</dd></div>
                  {view.job.experienceNote && <div><dt className="font-semibold">Experience notes</dt><dd>{view.job.experienceNote}</dd></div>}
                </dl>
              </div>
              <TrackApplication key={view.job.id} jobId={view.job.id} jobSource="sample" />
              <button type="button" className={`${buttonClass} mt-4`} disabled={busy}
                onClick={() => void copy(view.job.id)}>{pending === "copy" ? "Copying…" : "Make a private copy"}</button>
            </section>
          )}
        </section>
      )}

      <section aria-labelledby="saved-title" className="mt-8 border-t border-border pt-5">
        <h2 id="saved-title" className="text-xl font-semibold">Saved job descriptions</h2>
        {initialJobs === null ? <RetryPanel message="Private saved jobs could not be loaded." /> : !shownJobs.length && <EmptyState message="You have no saved job descriptions." action={{ label: "Paste a description", onClick: () => show({ type: "new" }) }} />}
        <ul className="mt-3 divide-y divide-border">
          {shownJobs.map((job) => (
            <li key={job.id} data-list-card="" className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <button data-shared-source={`job:private:${job.id}`} type="button" disabled={busy} className={`${linkClass} min-h-11 text-left wrap-anywhere`}
                  onClick={() => void load(job.id)}>{job.title}</button>
                <p className="text-sm text-ink-muted">{[job.practice ? "Private practice copy" : "Added by you", job.company, experienceLabel(job.minimumExperienceYears)].filter(Boolean).join(" · ")}</p>
              </div>
              <button type="button" disabled={busy} className="text-sm font-semibold text-danger hover:underline"
                aria-label={`Delete ${job.title}`} onClick={() => void remove(job.id)}>Delete</button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
