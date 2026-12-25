"use client";

import { useState, type FormEvent } from "react";
import { inputClass, linkClass } from "../../components/form-feedback";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";

export type ExternalJob = { id: string; url: string; title: string | null; company: string | null; notes: string | null; availability?: "closed" };
const endpoint = "/api/saved-external-jobs";

export function SavedExternalJobs({ initial }: { initial: ExternalJob[] | null }) {
  const [jobs, setJobs] = useState(initial ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initial ? "" : "Saved links could not be loaded.");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      if (!response.ok) throw new Error();
      const job = await response.json() as ExternalJob;
      setJobs((current) => [job, ...current]);
      form.reset();
    } catch { setError("Could not save the link. Check the URL and try again."); }
    finally { setBusy(false); }
  }

  async function remove(id: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${endpoint}/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error();
      setJobs((current) => current.filter((job) => job.id !== id));
    } catch { setError("Could not remove the link. Try again."); }
    finally { setBusy(false); }
  }

  return <section id="save-job-link" aria-labelledby="saved-external-title" className="mt-6 space-y-3">
    <h2 id="saved-external-title" className="text-xl font-semibold">Saved job links</h2>
    <form className="grid max-w-lg gap-2" onSubmit={(event) => void save(event)}>
      <label>Job link<input className={inputClass} name="url" type="url" required maxLength={2048} /></label>
      <label>Job title (optional)<input className={inputClass} name="title" maxLength={120} /></label>
      <label>Company (optional)<input className={inputClass} name="company" maxLength={120} /></label>
      <label>Notes (optional)<textarea className={inputClass} name="notes" maxLength={2000} /></label>
      <Button type="submit" disabled={busy}>Save job link</Button>
    </form>
    {error && <p role="alert">{error}</p>}
    {!error && jobs.length === 0 && <p>You have no saved job links.</p>}
    <ul className="space-y-2">{jobs.map((job) => <li key={job.id} className="space-y-2 rounded-lg border border-border p-3">
      <p className="wrap-anywhere"><strong>{job.title || new URL(job.url).hostname}</strong>{job.company && ` · ${job.company}`}</p>
      <p className="text-sm text-ink-muted">Saved by you</p>
      {job.availability === "closed" && <Badge>No longer listed</Badge>}
      {job.notes && <p className="whitespace-pre-wrap wrap-anywhere">{job.notes}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <a className={linkClass} href={job.url} target="_blank" rel="noopener noreferrer">Open on {new URL(job.url).hostname}</a>
        <Button variant="ghost" disabled={busy} onClick={() => {
          if (window.confirm("Remove this saved job link?")) void remove(job.id);
        }}>Remove</Button>
      </div>
    </li>)}</ul>
  </section>;
}
