import type { CSSProperties } from "react";
import { cn } from "../../lib/cn";
import { CountUp } from "./count-up";

function scoreBand(score: number) {
  return score >= 75 ? "text-link" : score >= 50 ? "text-warning" : "text-danger";
}

// Crossfade fixed arcs so neither SVG geometry nor color needs to animate.
const frameCount = 12;
const sweepProgress = Array.from({ length: frameCount }, (_, frame) => {
  const time = (frame + 1) / (frameCount + 1);
  return 1 - (1 - time) ** 2;
});

function ScoreArc({ score, className, style }: { score: number; className: string; style?: CSSProperties }) {
  return <circle cx="50" cy="50" r="43" pathLength="100" strokeWidth="8" strokeLinecap="round"
    strokeDasharray={`${score} 100`} className={cn("stroke-current", scoreBand(score), className)} style={style} />;
}

export function ScoreRing({ score, label, compact = false }: { score: number | null; label: string; compact?: boolean }) {
  return <div className={cn("relative grid shrink-0 place-items-center", compact ? "size-16" : "size-32")}>
    <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 size-full -rotate-90 fill-none">
      <circle cx="50" cy="50" r="43" strokeWidth="8" className="stroke-border" />
      {score !== null && (score > 0 ? <>
        <g className="score-ring-frames">
          {sweepProgress.map((progress, index) => (
            <ScoreArc key={progress} score={score * progress} className="score-ring-frame"
              style={{ "--frame-start": index / frameCount } as CSSProperties} />
          ))}
        </g>
        <ScoreArc score={score} className="score-ring-fill" />
      </> : <ScoreArc score={score} className="" />)}
    </svg>
    <span className={cn("font-semibold tabular-nums text-ink-strong", compact ? "text-sm" : "text-3xl")}>
      <span className="sr-only">{label}{score === null ? " unavailable" : " "}</span>
      {score === null ? <span aria-hidden="true">—</span> : <CountUp value={score} suffix="%" />}
    </span>
  </div>;
}
