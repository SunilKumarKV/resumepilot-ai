"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";

export type ProgressState = "waiting" | "queued" | "running" | "completed" | "failed" | "skipped" | "not_started";
export type ProgressStep = { label: string; state: ProgressState };

const stateLabels: Record<ProgressState, string> = {
  waiting: "Waiting", queued: "Queued", running: "Running", completed: "Completed",
  failed: "Failed", skipped: "Skipped", not_started: "Not started",
};

export function ProgressStages(props: { stages: readonly string[] } | { label: string; steps: readonly ProgressStep[] }) {
  if ("stages" in props) return <TimedStages stages={props.stages} />;
  const { label, steps } = props;
  const current = steps.findIndex(({ state }) => state === "running" || state === "queued");

  return <div className="min-w-0 rounded-ui-panel border border-border bg-surface p-3 sm:p-4">
    <ol aria-label={label} className="flex flex-wrap gap-x-4 gap-y-2">
      {steps.map(({ label: step, state }, index) => (
        <li key={step} aria-current={index === current ? "step" : undefined} data-progress-state={state}
          className="flex min-w-0 items-start gap-2 text-sm">
          <span aria-hidden="true" className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
            state === "completed" || index === current ? "border-link bg-tint text-link" :
              state === "failed" ? "border-danger text-danger" : "border-field-border text-ink-muted"}`}>{index + 1}</span>
          <span className="wrap-anywhere"><span className="block font-semibold">{step}</span>
            <span className="block text-xs text-ink-muted">{stateLabels[state]}</span></span>
        </li>
      ))}
    </ol>
    {current !== -1 && <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-muted">
      <div className="ai-working-shimmer h-full w-1/2 rounded-full bg-tint" />
    </div>}
  </div>;
}

function TimedStages({ stages }: { stages: readonly string[] }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setIndex((step) => Math.min(stages.length - 1, step + 1)), 2200);
    return () => window.clearInterval(timer);
  }, [stages]);

  return <div className="mt-3 flex items-center gap-2 text-sm font-medium text-link">
    <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
    <p role="status" aria-live="polite" aria-atomic="true">{stages[index]}…</p>
  </div>;
}
