"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FunnelChart } from "../../../components/ui/charts/funnel-chart";
import { Sparkline } from "../../../components/ui/charts/line-chart";
import { Button } from "../../../components/ui/button";
import { linkClass } from "../../../components/form-feedback";
import { candidateApi } from "../../../lib/candidate-api";

type Counts = { tracked: number; applied: number; interviewed: number; offers: number };
type Conversion = { count: number; denominator: number; percent: number | null };
type Analytics = {
  minimum: number; totals: Counts; trend: (Counts & { month: string })[];
  conversions: Record<"trackedToApplied" | "appliedToInterview" | "interviewToOffer", Conversion>;
};
const conversionLabels = {
  trackedToApplied: "Tracked to Applied", appliedToInterview: "Applied to Interview", interviewToOffer: "Interview to Offer",
} as const;
const monthDisplay = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });

export function ApplicationAnalyticsPanel() {
  const [data, setData] = useState<Analytics>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void candidateApi<Analytics>("/dashboard/application-analytics").then(
      (analytics) => { if (active) setData(analytics); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [attempt]);

  return <div className="min-w-0 rounded-ui-panel border border-border p-4 sm:p-5">
    <section aria-labelledby="application-analytics-title" className="space-y-3">
      <h2 id="application-analytics-title" className="text-xl font-semibold">Application success analytics</h2>
      <p className="text-sm text-ink-muted">The last six calendar months, grouped by when you started tracking each application (UTC). Practice applications are excluded.</p>
      {error ? <div role="alert" className="space-y-2">
        <p>Application analytics could not be loaded.</p>
        <Button variant="secondary" onClick={() => { setError(false); setAttempt((value) => value + 1); }}>Retry application analytics</Button>
      </div> : !data ? <p role="status">Loading application analytics…</p> : data.totals.tracked < data.minimum ?
        <p>Track at least {data.minimum} applications to see trends. You have {data.totals.tracked} in this period.{" "}
          <Link href="/applications" className={linkClass}>Open Applications</Link>
        </p> : <>
          <p className="text-sm text-ink-muted">Conversions count applications with both stages recorded. Skipped stages are never inferred. A conversion needs at least {data.minimum} applications at the starting stage to show a percentage.</p>
          <dl className="grid gap-2 sm:grid-cols-3">
            {Object.entries(data.conversions).map(([id, { count, denominator, percent }]) => <div key={id} className="rounded border border-border p-2">
              <dt className="font-semibold">{conversionLabels[id as keyof typeof conversionLabels]}</dt>
              <dd>{count} of {denominator} · {percent === null ? "Small sample" : `${percent}%`}</dd>
            </div>)}
          </dl>
          <h3 className="font-semibold">Monthly cohorts</h3>
          <p className="text-sm text-ink-muted">Counts reflect outcomes recorded so far. Recent cohorts have had less time to progress.</p>
          <div role="region" aria-label="Monthly application counts" tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-focus">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Tracked, applied, interviewed and offers by tracking month</caption>
              <thead><tr className="border-b border-border">
                <th scope="col" className="p-1">Month</th><th scope="col" className="p-1">Tracked</th>
                <th scope="col" className="p-1">Applied</th><th scope="col" className="p-1">Interviewed</th><th scope="col" className="p-1">Offers</th>
              </tr></thead>
              <tbody>{data.trend.map(({ month, tracked, applied, interviewed, offers }) => <tr key={month} className="border-b border-border">
                <th scope="row" className="p-1">{monthDisplay.format(new Date(`${month}-01T00:00:00Z`))}</th>
                <td className="p-1">{tracked}</td><td className="p-1">{applied}</td><td className="p-1">{interviewed}</td><td className="p-1">{offers}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </>}
    </section>
    {!error && data && data.totals.tracked >= data.minimum && <div className="mt-4 border-t border-border pt-3">
        {Object.values(data.conversions).some(({ percent }) => percent !== null) && <>
          <h3 className="font-semibold">Recorded application conversions</h3>
          <FunnelChart label="Recorded application conversions" steps={Object.entries(data.conversions).map(([id, { count, denominator, percent }]) => ({
            label: conversionLabels[id as keyof typeof conversionLabels], value: percent,
            display: percent === null ? "Small sample" : `${percent}% (${count} of ${denominator})`,
          }))} />
        </>}
        <h3 className="font-semibold">Applications tracked by month</h3>
        <Sparkline label="Applications tracked by month" data={data.trend.map(({ month, tracked }) => ({
          label: monthDisplay.format(new Date(`${month}-01T00:00:00Z`)), value: tracked, display: String(tracked),
        }))} />
    </div>}
  </div>;
}
