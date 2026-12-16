"use client";

import { toast } from "sonner";

import { expireSession } from "../../lib/session-feedback";

import Link from "next/link";
import { useRef, useState } from "react";
import { buttonClass, linkClass, readError } from "../../components/form-feedback";
import type { MatchResult } from "../../components/match-result";

type Comparison = MatchResult & { comparisonToken: string };

export function SaveAnalysis({ result, onChanged }: {
  result: Comparison;
  onChanged: (comparison: Comparison, message: string) => void;
}) {
  const request = useRef<string | null>(null);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function save() {
    if (inFlight.current || report) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      request.current ??= crypto.randomUUID();
      const response = await fetch("/api/saved-analyses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: request.current, comparisonToken: result.comparisonToken,
          resumeId: result.resume.id, jobId: result.job.id, jobSource: result.job.source,
        }),
      });
      if (response.status === 401) {
        expireSession();
      } else if (response.status === 409) {
        const conflict = await response.json();
        if (conflict.code === "comparison_changed") onChanged(conflict.comparison, conflict.message);
        else setError("The comparison has changed. Compare again before saving.");
      } else if (!response.ok) {
        setError((await readError(response)).message);
      } else {
        const saved = await response.json();
        setReport(saved.id);
        toast.success("Match report saved.");
      }
    } catch {
      toast.error("The report could not be saved. Try again.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="mt-5">
      {report ? (
        <p role="status" className="text-sm">
          Analysis saved. <Link className={linkClass} href={`/dashboard/${report}`}>Open saved report</Link>
        </p>
      ) : (
        <button type="button" className={buttonClass} disabled={saving} onClick={() => void save()}>
          {saving ? "Saving analysis…" : "Save Analysis"}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}
