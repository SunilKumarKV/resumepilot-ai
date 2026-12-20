"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Button } from "../../../components/ui/button";
import { linkClass } from "../../../components/form-feedback";

const steps = [
  { target: "career-readiness", title: "Check your activity", detail: "Career readiness shows the resumes, comparisons, and applications in your workspace." },
  { target: "next-step", title: "Find your next action", detail: "Your next step points to what you can do with your current resume and comparisons." },
  { target: "saved-analyses-title", title: "Revisit a comparison", detail: "Saved analyses let you reopen the match score and evidence from an earlier comparison." },
] as const;
const changed = "resumepilot:tour";
const memory = new Map<string, string>();

function subscribe(callback: () => void) {
  window.addEventListener(changed, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(changed, callback);
    window.removeEventListener("storage", callback);
  };
}

export function FirstRunTour({ accountId, eligible, replay }: { accountId: string; eligible: boolean; replay: boolean }) {
  const key = `resumepilot:tour:${accountId}`;
  const state = useSyncExternalStore(subscribe, () => {
    try { return memory.get(key) ?? localStorage.getItem(key) ?? (eligible ? "0" : "done"); }
    catch { return memory.get(key) ?? (eligible ? "0" : "done"); }
  }, () => "done");

  useEffect(() => {
    if (!replay) return;
    const url = new URL(location.href);
    if (url.searchParams.get("tour") !== "replay") return;
    url.searchParams.delete("tour");
    history.replaceState(null, "", url);
    writeTour(key, "0");
  }, [key, replay]);

  const paused = state.startsWith("paused:");
  const index = Number(paused ? state.slice(7) : state);
  const step = steps[index];

  useEffect(() => {
    if (!step || paused) return;
    document.body.dataset.tourTarget = step.target;
    return () => { delete document.body.dataset.tourTarget; };
  }, [step, paused]);

  if (!step) return null;
  if (paused) return <div className="mb-4"><Button id="resume-workspace-tour" variant="secondary" onClick={() => {
    writeTour(key, String(index));
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-tour-action=next]")?.focus());
  }}>Resume tour</Button></div>;

  function dismiss() {
    writeTour(key, `paused:${index}`);
    requestAnimationFrame(() => document.getElementById("resume-workspace-tour")?.focus());
  }

  return <aside aria-label="Workspace tour" className="mb-4 space-y-2 rounded-ui-panel border border-link bg-surface-muted p-4"
    onKeyDown={(event) => {
      if (event.key === "Escape") dismiss();
    }}>
    <div aria-live="polite">
      <p className="text-sm font-semibold text-link">Workspace tour · {index + 1} of {steps.length}</p>
      <h2 className="font-semibold">{step.title}</h2>
      <p className="text-sm text-ink-muted">{step.detail}</p>
    </div>
    <a href={`#${step.target}`} className={`inline-flex min-h-11 items-center ${linkClass}`}>Show on dashboard</a>
    <div className="flex flex-wrap gap-2">
      <Button data-tour-action="back" variant="secondary" className="min-h-11" disabled={index === 0}
        onClick={() => writeTour(key, String(index - 1))}>Back</Button>
      <Button data-tour-action="next" className="min-h-11" onClick={() => {
        writeTour(key, index + 1 === steps.length ? "done" : String(index + 1));
        if (index + 1 === steps.length) requestAnimationFrame(() => document.getElementById("main-content")?.focus());
      }}>
        {index + 1 === steps.length ? "Finish tour" : "Next tour step"}
      </Button>
      <Button variant="ghost" className="min-h-11" onClick={dismiss}>Dismiss tour</Button>
    </div>
  </aside>;
}

function writeTour(key: string, value: string) {
  try { localStorage.setItem(key, value); memory.delete(key); }
  catch { memory.set(key, value); }
  window.dispatchEvent(new Event(changed));
}
