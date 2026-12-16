import { EmptyState } from "../../../components/ui/empty-state";
import type { Metadata } from "next";
import Link from "next/link";
import { RetryPanel } from "../../../components/retry-panel";
import { AccountLayout } from "../../../components/account-layout";
import { linkClass } from "../../../components/form-feedback";
import { LiveFilters, readFilters } from "../live-filters";
import { LiveJobCard } from "../live-job-card";
import { SavedSearches } from "../saved-searches";
import { placementRequest } from "../placement-api";
import type { CampusJob, Membership } from "../placement-api";

export const metadata: Metadata = { title: "Placement Cell" };

export default async function PlacementPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const filters = readFilters(query);
  const params = new URLSearchParams(filters);
  const cursor = typeof query.after === "string" ? query.after : undefined;
  const first = params.toString();
  if (cursor) params.set("after", cursor);
  const [memberships, listings, searches] = await Promise.all([
    placementRequest("/placement/memberships"), placementRequest(`/live-jobs?${params}`), placementRequest("/saved-job-searches"),
  ]);
  if (!memberships?.ok || (!listings?.ok && listings?.status !== 400)) return (
    <AccountLayout title="Placement Cell"><RetryPanel message="Placement information could not be loaded." /></AccountLayout>
  );
  const cells: Membership[] = await memberships.json();
  const { listings: jobs, next }: { listings: CampusJob[]; next: string | null } = listings.ok ? await listings.json() : { listings: [], next: null };

  return (
    <AccountLayout title="Placement Cell" wide>
      {cells.length ? (
        <ul className="space-y-2">
          {cells.map(({ cell, role }) => <li key={cell.id}>
            {role === "coordinator"
              ? <Link className={linkClass} href={`/placement/${cell.id}`}>Manage {cell.name}</Link>
              : <p>{cell.name} · Student member</p>}
          </li>)}
        </ul>
      ) : <EmptyState message="Ask your placement coordinator for an invitation to join your campus." action={{ label: "Open Live Jobs", href: "#live-jobs" }} />}
      <h2 id="live-jobs" className="mt-6 text-xl font-semibold">Live Jobs</h2>
      <form key={first} action="/placement#live-jobs"><LiveFilters filters={filters} /></form>
      <Link className={`${linkClass} mt-3 inline-block`} href="/recommendations/live">Live recommendations</Link>
      {!listings.ok && <p role="alert">Check the filter values and try again.</p>}
      {listings.ok && !jobs.length && <EmptyState message="No published campus jobs are available to you." action={{ label: "Paste a job description", href: "/jobs" }} />}
      {searches?.ok ? <SavedSearches initial={await searches.json()} filters={filters} />
        : <RetryPanel message="Saved searches could not be loaded." />}
      <ul className="mt-3 space-y-3">
        {jobs.map((job) => (
          <li key={job.id} className="rounded-lg border border-border-strong p-4"><LiveJobCard job={job} /></li>
        ))}
      </ul>
      <nav aria-label="Live jobs pages" className="mt-3 flex gap-4">
        {cursor && <Link className={linkClass} href={`/placement?${first}#live-jobs`}>First page</Link>}
        {next && <Link className={linkClass} href={`/placement?${new URLSearchParams({ ...filters, after: next })}#live-jobs`}>Next page</Link>}
      </nav>
    </AccountLayout>
  );
}
