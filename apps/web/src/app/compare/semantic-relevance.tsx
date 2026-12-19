"use client";

import { useState } from "react";
import { buttonClass, readError } from "../../components/form-feedback";
import { expireSession } from "../../lib/session-feedback";

type Signal = { available: true; similarity: number; skills: string[] } | { available: false; reason: string };

export function SemanticRelevance({ resumeId, jobId }: { resumeId: string; jobId: string }) {
  const [result, setResult] = useState<Signal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function request() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/semantic-relevance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeId, jobId, consent: true }),
      });
      if (response.status === 401) { expireSession(); return; }
      if (!response.ok) { setError((await readError(response)).message); return; }
      setResult(await response.json());
    } catch { setError("Semantic relevance could not be checked. Try again."); }
    finally { setBusy(false); }
  }
  return <section aria-label="Semantic relevance" className="mt-5 space-y-2 rounded-lg border border-border p-4">
    <h3 className="font-semibold">Semantic relevance</h3>
    <p className="text-sm">This separate signal compares relevant reviewed skill names with the listing. If Gemini embeddings are configured, those skill names are sent to Google. The Job Match Score stays the same.</p>
    <button type="button" className={buttonClass} disabled={busy} onClick={() => void request()}>{busy ? "Checking…" : "Check semantic relevance"}</button>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {result && <p role="status">{result.available ?
      `Cosine similarity ${result.similarity.toFixed(2)} (scale −1 to 1) · Reviewed skills: ${result.skills.join(", ")}.` : result.reason}</p>}
  </section>;
}
