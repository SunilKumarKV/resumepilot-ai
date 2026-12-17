"use client";

import { useRouteMonitor } from "../lib/route-monitor";
import { buttonClass } from "../components/form-feedback";

export default function AppError({ reset }: { reset: () => void }) {
  useRouteMonitor();
  return <main className="mx-auto max-w-xl space-y-4 px-6 py-12">
    <h1 className="text-3xl font-semibold">This page could not be loaded</h1>
    <button type="button" className={buttonClass} onClick={() => reset()}>Try again</button>
  </main>;
}
