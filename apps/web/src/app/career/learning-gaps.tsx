"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { inputClass, linkClass, readError } from "../../components/form-feedback";

type Suggestions = { listingCount: number; suggestions: Array<{
  skill: string; steps: string[]; resource: string | null; listings: Array<{ id: string; title: string }>;
}> };

export function LearningGaps({ resumes }: { resumes: Array<{ id: string; fileName: string }> }) {
  const [result, setResult] = useState<Suggestions | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const resumeId = new FormData(event.currentTarget).get("resumeId");
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/career/learning-gaps", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resumeId, consent: true }),
      });
      if (!response.ok) setError((await readError(response)).message);
      else setResult(await response.json());
    } catch {
      setError("Career learning plans are unavailable right now. Try again later.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="mt-6 space-y-3 rounded-xl border border-border p-4" aria-labelledby="learning-gaps-heading">
    <h2 id="learning-gaps-heading" className="text-xl font-semibold">Learning priorities from saved jobs</h2>
    <p className="text-sm text-ink-muted">Compare a reviewed resume with your saved job descriptions. Only the unmatched skill names go to the AI provider to write a plan.</p>
    {resumes.length ? <form className="grid gap-3" onSubmit={generate} aria-busy={busy}>
      <label>Reviewed resume
        <select name="resumeId" required className={inputClass}>
          <option value="">Choose a resume</option>
          {resumes.map(({ id, fileName }) => <option key={id} value={id}>{fileName}</option>)}
        </select>
      </label>
      <div><Button type="submit" disabled={busy}>{busy ? "Writing learning plans…" : "Generate learning plans"}</Button></div>
    </form> : <Link className={linkClass} href="/resumes">Review a resume</Link>}
    {error && <p role="alert">{error}</p>}
    {result?.suggestions.length === 0 && <p role="status">{result.listingCount
      ? "No missing skills were found in your saved jobs." : "Save a job description to see learning priorities."}</p>}
    {result && result.suggestions.length > 0 && <>
      <p className="text-sm text-ink-muted">AI-written from your resume and these jobs. Use the plans as guidance.</p>
      <ul className="space-y-3">{result.suggestions.map(({ skill, steps, resource, listings }) => <li key={skill} className="space-y-2 rounded-lg border border-border p-3">
        <h3 className="font-semibold">{skill}</h3>
        <p>Appears in {listings.length} of your {result.listingCount} saved jobs.</p>
        <ol className="list-decimal space-y-1 ps-5">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
        {resource && <a href={resource} className={linkClass} target="_blank" rel="noopener noreferrer">Official documentation</a>}
        <details>
          <summary>View matching saved jobs</summary>
          <ul>{listings.map(({ id, title }) => <li key={id}><Link className={linkClass} href={`/jobs?jobId=${id}`}>{title}</Link></li>)}</ul>
        </details>
      </li>)}</ul>
    </>}
  </section>;
}
