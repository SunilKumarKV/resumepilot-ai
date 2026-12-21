import Link from "next/link";
import { CountUp } from "../../../components/ui/count-up";

export function ReadinessCard({ metrics }: { metrics: { title: string; count: number; href: string }[] }) {
  return <section aria-labelledby="career-readiness" className="rounded-ui-panel border border-border bg-surface-muted p-4 shadow-ui-low sm:p-6">
    <h2 id="career-readiness" className="text-2xl font-semibold tracking-tight">Career readiness</h2>
    <p className="mt-1 text-sm text-ink-muted">Your resumes, comparisons, and application activity.</p>
    <dl aria-label="Account totals" className="mt-4 grid grid-cols-2 gap-2">
      {metrics.map(({ title, count, href }) => (
        <div key={title} className="min-w-0 rounded-ui-control border border-border bg-surface p-3">
          <dt className="text-sm font-semibold text-ink-muted"><Link className="wrap-anywhere hover:underline" href={href}>{title}</Link></dt>
          <dd className="mt-1 text-3xl font-semibold tabular-nums"><CountUp value={count} /></dd>
        </div>
      ))}
    </dl>
  </section>;
}
