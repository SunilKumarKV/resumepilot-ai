import { Brand } from "../components/brand";
import { Skeleton } from "../components/loading-shapes";

export default function Loading() {
  return <main className="grid min-h-dvh place-items-center p-6">
    <div className="w-full max-w-xs rounded-ui-panel border border-border bg-surface p-6 shadow-ui-raised">
      <Brand />
      <p role="status" className="mt-4 text-sm font-medium text-ink-muted">Loading ResumePilot AI…</p>
      <Skeleton className="mt-3 h-1.5 w-full" />
    </div>
  </main>;
}
