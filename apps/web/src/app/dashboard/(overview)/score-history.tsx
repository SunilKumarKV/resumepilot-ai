import { Reveal } from "../../../components/reveal";
import type { ReportSummary } from "../history-api";
import { reportDate } from "../history-api";

export function ScoreHistory({ reports }: { reports: ReportSummary[] }) {
  const scored = reports.flatMap(({ score, ...report }) => score === null ? [] : [{ ...report, score }])
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const first = scored[0];
  const last = scored.at(-1);
  const start = first ? Date.parse(first.createdAt) : 0;
  const duration = last ? Date.parse(last.createdAt) - start : 0;
  const points = scored.map(({ score, createdAt }, index) => ({
    x: scored.length === 1 ? 150 : 6 + (duration > 0 ? (Date.parse(createdAt) - start) / duration : index / (scored.length - 1)) * 288,
    y: 114 - score * 1.08,
  }));
  return <Reveal aria-labelledby="score-history-title" className="min-w-0 rounded-ui-panel border border-border bg-surface-muted p-4 sm:p-5">
    <h2 id="score-history-title" className="text-xl font-semibold">Match scores over time</h2>
    {!first || !last ? <p className="mt-2 text-sm text-ink-muted">Scored reports on this page will appear here.</p> :
      <figure className="mt-3">
        <svg viewBox="0 0 300 120" preserveAspectRatio="none" aria-hidden="true" className="h-28 w-full overflow-visible">
          {[6, 60, 114].map((y) => <line key={y} x1="6" x2="294" y1={y} y2={y} className="stroke-border-strong" strokeDasharray="3 4" />)}
          <polyline points={points.map(({ x, y }) => `${x},${y}`).join(" ")} fill="none" strokeWidth="2.5"
            vectorEffect="non-scaling-stroke" className="stroke-link" />
          {points.map(({ x, y }, i) => <circle key={scored[i].id} cx={x} cy={y} r="3" className="fill-link" />)}
        </svg>
        <figcaption className="mt-2 text-sm text-ink-muted">
          {first.id === last.id ? `One scored report · ${first.score}%` : `${scored.length} reports on this page · First ${first.score}% · Latest ${last.score}%`}
        </figcaption>
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold">View score data</summary>
          <ol className="mt-2 space-y-1">
            {scored.map(({ id, score, jobTitle, createdAt }) => <li key={id} className="wrap-anywhere">
              <time dateTime={createdAt}>{reportDate.format(new Date(createdAt))} UTC</time> · {jobTitle} · {score}%
            </li>)}
          </ol>
        </details>
      </figure>}
  </Reveal>;
}
