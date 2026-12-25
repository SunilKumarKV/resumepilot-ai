import { EmptyState } from "../../../components/ui/empty-state";
import type { Metadata } from "next";
import Link from "next/link";
import { AccountLayout } from "../../../components/account-layout";
import { linkClass } from "../../../components/form-feedback";
import { RetryPanel } from "../../../components/retry-panel";
import { AdzunaAttribution, providerLabel } from "../live-job-source";
import { placementRequest } from "../placement-api";

export const metadata: Metadata = { title: "Job alerts" };

type JobAlert = {
  id: string;
  kind: "match" | "deadline";
  createdAt: string;
  job: { id: string; title: string; closingDate: string | null; cell: { name: string } | null; provider?: string | null; sourceKind?: "practice" | "provider" | "campus" };
};

export default async function JobAlertsPage() {
  const response = await placementRequest("/job-notifications");
  const alerts: JobAlert[] | null = response?.ok ? await response.json() : null;
  return <AccountLayout title="Job alerts">
    <Link className={linkClass} href="/placement#live-jobs">Live Jobs and saved searches</Link>
    <Link className={`${linkClass} ml-4`} href="/notifications">Open notifications</Link>
    {!alerts ? <RetryPanel message="Job alerts could not be loaded." /> :
      !alerts.length ? <EmptyState message="There are no job alerts yet." action={{ label: "Manage saved searches", href: "/placement#saved-search-title" }} /> :
        <ul className="mt-4 space-y-3">
          {alerts.map(({ id, kind, createdAt, job }) => <li key={id} className="rounded-lg border border-border p-4">
            <h2 className="font-semibold">{kind === "match" ? "New saved search match" : "Application deadline approaching"}</h2>
            <Link className={linkClass} href={`/placement/live/${job.id}`}>{job.title}</Link>
            <AdzunaAttribution provider={job.provider} />
            <p>{job.sourceKind === "practice" ? "Practice job" : job.cell?.name ?? `via ${providerLabel(job)}`}{job.closingDate && ` · Closes ${job.closingDate.slice(0, 10)} UTC`}</p>
            <time className="text-sm text-ink-muted" dateTime={createdAt}>{createdAt.slice(0, 10)} UTC</time>
          </li>)}
        </ul>}
  </AccountLayout>;
}
