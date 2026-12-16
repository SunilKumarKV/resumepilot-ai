"use client";

import dynamic from "next/dynamic";

export const ApplicationTrackerPanel = dynamic(() => import("./tracker").then((module) => module.ApplicationTracker), {
  loading: () => <p role="status" className="rounded-xl bg-surface-muted p-4 text-sm text-ink-muted">Loading applications…</p>,
});
