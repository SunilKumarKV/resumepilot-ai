"use client";

import { useState, type FormEvent } from "react";
import { inputClass, linkClass, readError } from "../../components/form-feedback";
import { Button } from "../../components/ui/button";
import { expireSession } from "../../lib/session-feedback";
import type { JobFields } from "./job-form";

export function JobUrlImport({ onReview, onPaste }: { onReview: (draft: JobFields) => void; onPaste: () => void }) {
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setDenied(false);
    try {
      const response = await fetch("/api/jobs/import-url", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }),
      });
      if (response.status === 401) return expireSession();
      if (!response.ok) {
        const body = await response.clone().json().catch(() => null);
        setError((await readError(response)).message);
        setDenied(body?.code === "job_import_denied");
        return;
      }
      onReview(await response.json());
    } catch {
      setError("Import could not be completed. Try again or paste the description.");
    } finally {
      setPending(false);
    }
  }

  return <form className="grid min-w-0 gap-3" onSubmit={submit} aria-busy={pending}>
    <label className="min-w-0">Public job link
      <input required type="url" maxLength={2048} className={inputClass} value={url}
        onChange={(event) => { setUrl(event.target.value); setError(""); setDenied(false); }}
        placeholder="https://company.example/jobs/123" aria-describedby="job-import-note" />
    </label>
    <p id="job-import-note" className="text-sm text-ink-muted">Use a public HTTPS posting. Some job sites restrict automated access.</p>
    <div><Button type="submit" disabled={pending}>{pending ? "Reading posting…" : "Import for review"}</Button></div>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {denied && <div className="flex flex-wrap gap-3">
      <a href="#save-job-link" className={linkClass}>Save a job link</a>
      <button type="button" className={linkClass} onClick={onPaste}>Paste the description to get matching</button>
    </div>}
  </form>;
}
