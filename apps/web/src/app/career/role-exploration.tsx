"use client";

import Link from "next/link";
import { useState } from "react";
import { buttonClass, inputClass, linkClass } from "../../components/form-feedback";
import { careerRequest, type Data } from "./model";

type Result = { state: "sparse" | "ready"; suggestions: Array<{ task: string; source: { id: string; title: string; excerpt: string } }> };

export function RoleExploration({ goalId, provider }: { goalId: string; provider: Data["provider"] }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  return <section aria-labelledby="role-exploration-title" className="space-y-3 rounded-xl border border-border-strong bg-surface p-4">
    <h2 id="role-exploration-title" className="text-xl font-semibold">Explore related roles</h2>
    <p className="text-sm">Explore roles using excerpts from eligible Live Jobs. If Gemini is configured, it receives the role question and selected excerpts. Resume data and interview answers stay outside this request.</p>
    <form className="space-y-2" onSubmit={async (event) => {
      event.preventDefault();
      const question = new FormData(event.currentTarget).get("question");
      setBusy(true);
      setError("");
      setResult(null);
      try {
        setResult(await careerRequest<Result>(`/${goalId}/explore`, "POST", { question, provider, consent: true }));
      } catch (error) { setError(error instanceof Error ? error.message : "Role exploration is unavailable."); }
      finally { setBusy(false); }
    }}>
      <label className="font-medium" htmlFor="role-exploration-question">Role exploration question</label>
      <input id="role-exploration-question" className={inputClass} name="question" required maxLength={600} disabled={busy || provider === "disabled"} />
      <button type="submit" className={buttonClass} disabled={busy || provider === "disabled"}>{busy ? "Finding relevant listings…" : "Explore roles"}</button>
    </form>
    {provider === "disabled" && <p>Role exploration requires an AI provider.</p>}
    {error && <p role="alert" className="text-danger">{error}</p>}
    {result?.state === "sparse" && <p role="status">There aren’t enough eligible listing excerpts for this question. Try a more specific role or skill.</p>}
    {result?.state === "ready" && <p className="text-sm text-ink-muted">{provider === "gemini" ? "AI-written from the cited jobs. Use the suggestions as guidance." : "Test mode"}</p>}
    {result?.state === "ready" && <ul aria-label="Grounded role suggestions" className="space-y-3">
      {result.suggestions.map(({ task, source }) => <li key={source.id} className="space-y-2 rounded-lg border border-border p-3 wrap-anywhere">
        <p>{task}</p>
        <p className="text-sm">Source · <Link className={linkClass} href={`/placement/live/${source.id}`}>{source.title}</Link></p>
        <blockquote className="border-s-2 border-link ps-3 text-sm">{source.excerpt}</blockquote>
      </li>)}
    </ul>}
  </section>;
}
