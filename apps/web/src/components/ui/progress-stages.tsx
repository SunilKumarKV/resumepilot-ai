"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";

export function ProgressStages({ stages }: { stages: readonly string[] }) {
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
