import { EmptyState } from "../../../components/ui/empty-state";
import type { Metadata } from "next";
import Link from "next/link";
import { RetryPanel } from "../../../components/retry-panel";
import { AccountLayout } from "../../../components/account-layout";
import { linkClass } from "../../../components/form-feedback";
import { LiveFilters, readFilters } from "../live-filters";
import { LiveSearchForm } from "../live-search-form";
import { LiveJobsEmpty, LiveJobsFreshness, type LiveSyncStatus } from "../live-job-status";
import { LiveJobCard } from "../live-job-card";
import { SavedSearches } from "../saved-searches";
import { placementRequest } from "../placement-api";
import type { CampusJob, Membership } from "../placement-api";

export const metadata: Metadata = { title: "Placement Cell" };

export default async function PlacementPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const requestSearch = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item === "string") requestSearch.append(key, item);
    }
  }
  const filters = readFilters(query);
  const params = new URLSearchParams(filters);
  const cursor = typeof query.after === "string" ? query.after : undefined;
  const hybrid = query.mode === "hybrid";
  const page = typeof query.page === "string" && /^[1-9]\d{0,3}$/.test(query.page) ? Number(query.page) : 1;
  const first = new URLSearchParams({ ...filters, ...(hybrid && { mode: "hybrid" }) }).toString();
  if (cursor) params.set("after", cursor);
  if (!hybrid) params.set("sort", "newest");
  if (page > 1) params.set("page", String(page));
  const [memberships, listings, searches, syncStatus] = await Promise.all([
    placementRequest("/placement/memberships"), placementRequest(`/live-jobs${hybrid ? "/hybrid" : ""}?${params}`), placementRequest("/saved-job-searches"),
    placementRequest("/live-jobs/status"),
  ]);
  const cells: Membership[] | null = memberships?.ok ? await memberships.json() : null;
  const sync: LiveSyncStatus | undefined = syncStatus?.ok ? await syncStatus.json() : undefined;
  const { listings: jobs, next, nextPage, mode }: { listings: CampusJob[]; next: string | null; nextPage?: number | null; mode?: string } = listings?.ok ? await listings.json() : { listings: [], next: null };

  return (
    <AccountLayout title="Placement Cell" wide>
      {!cells ? <RetryPanel message="Placement memberships could not be loaded." /> : cells.length ? (
        <ul className="space-y-2">
          {cells.map(({ cell, role }) => <li key={cell.id}>
            {role === "coordinator"
              ? <Link className={linkClass} href={`/placement/${cell.id}`}>Manage {cell.name}</Link>
              : <p>{cell.name} · Student member</p>}
          </li>)}
        </ul>
      ) : <EmptyState message="Ask your placement coordinator for an invitation to join your campus." action={{ label: "Open Live Jobs", href: "/jobs#live-jobs" }} />}
      <h2 id="live-jobs" className="mt-6 text-xl font-semibold">Live Jobs</h2>
      <LiveJobsFreshness sync={sync} />
      <LiveSearchForm key={first}><LiveFilters filters={filters} hybrid={hybrid} /></LiveSearchForm>
      <Link className={`${linkClass} mt-3 inline-block`} href="/recommendations/live">Live recommendations</Link>
      {hybrid && listings?.ok && <p role="status" className="mt-2 text-sm text-ink-muted">
        {mode === "hybrid" ? "Showing keyword and semantic results." : "Showing keyword results while semantic search is unavailable."}
      </p>}
      {!listings?.ok && (listings?.status === 400 ?
        <p role="alert">Check the filter values and try again.</p> : <RetryPanel message="Live jobs could not be loaded." />)}
      {listings?.ok && !jobs.length && <LiveJobsEmpty filtered={Object.values(filters).some(Boolean)} clearHref="/placement#live-jobs" />}
      {searches?.ok ? <SavedSearches initial={await searches.json()} filters={filters} />
        : <RetryPanel message="Saved searches could not be loaded." />}
      <ul data-live-search={requestSearch.toString()} className="mt-3 space-y-3">
        {jobs.map((job) => (
          <li key={job.id} data-list-card="" className="rounded-lg border border-border-strong p-4"><LiveJobCard job={job} /></li>
        ))}
      </ul>
      <nav aria-label="Live jobs pages" className="mt-3 flex gap-4">
        {(cursor || page > 1) && <Link className={linkClass} href={`/placement?${first}#live-jobs`}>First page</Link>}
        {next && <Link className={linkClass} href={`/placement?${new URLSearchParams({ ...filters, ...(hybrid && { mode: "hybrid" }), after: next })}#live-jobs`}>Next page</Link>}
        {nextPage && <Link className={linkClass} href={`/placement?${new URLSearchParams({ ...filters, ...(hybrid && { mode: "hybrid" }), page: String(nextPage) })}#live-jobs`}>Next page</Link>}
      </nav>
    </AccountLayout>
  );
}
