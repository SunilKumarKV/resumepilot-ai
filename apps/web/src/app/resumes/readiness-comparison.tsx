"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, inputClass } from "../../components/form-feedback";
import type { Readiness } from "./readability-panel";
import type { ResumeMetadata } from "./resume-library";

function assessed(readiness: Readiness) {
  return readiness.checks.filter(({ status }) => status !== "Unable to assess").map(({ id }) => id).sort().join(",");
}

export function ReadinessComparison({ resumes }: { resumes: ResumeMetadata[] }) {
  const [pair, setPair] = useState<[Readiness, Readiness] | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    setPair(null);
    setError("");
    const form = new FormData(event.currentTarget);
    const before = String(form.get("before"));
    const after = String(form.get("after"));
    if (before === after) {
      setError("Choose two different uploads.");
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      const [first, second] = await Promise.all([before, after].map(async (id) => {
        const response = await fetch(`/api/resumes/${encodeURIComponent(id)}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Resume unavailable");
        const { readiness }: { readiness: Readiness } = await response.json();
        return readiness;
      }));
      if (first.version !== second.version) throw new Error("Rubric changed");
      setPair([first, second]);
    } catch {
      setError("The selected uploads could not be compared. Refresh and try again.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (resumes.length < 2) return null;
  const changes = pair?.[0].checks.flatMap((before) => {
    const after = pair[1].checks.find(({ id }) => id === before.id);
    return after && after.status !== before.status ? [{ label: before.label, before: before.status, after: after.status }] : [];
  });

  return (
    <section aria-labelledby="readiness-compare-title" className="mt-7 space-y-3 border-t border-border pt-5">
      <h2 id="readiness-compare-title" className="text-xl font-semibold">Compare ATS readiness</h2>
      <form onSubmit={compare} onChange={() => { setPair(null); setError(""); }} aria-busy={pending}>
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
          {(["before", "after"] as const).map((side) => <label key={side} className="font-medium">
            {side === "before" ? "Before resume" : "After resume"}
            <select required name={side} className={inputClass} defaultValue="">
              <option value="" disabled>Select an upload</option>
              {resumes.map(({ id, fileName, createdAt }) => <option key={id} value={id}>
                {fileName} · {createdAt.slice(0, 16).replace("T", " ")} UTC
              </option>)}
            </select>
          </label>)}
          <div><button className={buttonClass} type="submit">{pending ? "Comparing…" : "Compare readiness"}</button></div>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {pair && <div className="space-y-2" aria-live="polite">
        <p>Before coverage {pair[0].assessablePoints}% · After coverage {pair[1].assessablePoints}%</p>
        {assessed(pair[0]) !== assessed(pair[1]) ? <p>The uploads support different checks. Compare the individual findings below.</p> :
          pair[0].score === null || pair[1].score === null ? <p>Insufficient data for a score change.</p> :
            <p>{pair[0].score}% → {pair[1].score}% · {pair[1].score - pair[0].score} percentage points</p>}
        {changes?.length ? <ul className="list-disc pl-5">{changes.map((change) =>
          <li key={change.label}>{change.label}: {change.before} → {change.after}</li>)}</ul> : <p>No check statuses changed.</p>}
      </div>}
    </section>
  );
}
