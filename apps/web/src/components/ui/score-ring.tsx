import type { CSSProperties } from "react";
import { cn } from "../../lib/cn";

export function ScoreRing({ score, label, compact = false }: { score: number | null; label: string; compact?: boolean }) {
  const band = score === null ? "" : score >= 75 ? "text-link" : score >= 50 ? "text-warning" : "text-danger";
  const display = score === null ? "—" : `${score}%`;
  return <div className={cn("relative grid shrink-0 place-items-center", compact ? "size-16" : "size-32")}>
    <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 size-full -rotate-90 fill-none">
      <circle cx="50" cy="50" r="43" strokeWidth="8" className="stroke-border" />
      {score !== null && <circle cx="50" cy="50" r="43" pathLength="100" strokeWidth="8" strokeLinecap="round"
        strokeDasharray={`${score} 100`} className={cn("score-ring-fill stroke-current", band)}
        style={{ "--score": score } as CSSProperties} />}
    </svg>
    <span className={cn("font-semibold tabular-nums text-ink-strong", compact ? "text-sm" : "text-3xl")}>
      <span className="sr-only">{label}{score === null ? " unavailable" : " "}</span><span aria-hidden={score === null || undefined}>{display}</span>
    </span>
  </div>;
}
