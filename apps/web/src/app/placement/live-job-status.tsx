import Link from "next/link";
import { linkClass } from "../../components/form-feedback";
import { EmptyState } from "../../components/ui/empty-state";

export type LiveSyncStatus = { lastSuccessfulSyncAt: string | null; checkedAt: string };

export function LiveJobsFreshness({ sync }: { sync?: LiveSyncStatus }) {
  const updated = sync?.lastSuccessfulSyncAt;
  if (!updated) return <p className="text-sm text-ink-muted">
    {sync ? "No successful provider sync recorded yet." : "Sync time is unavailable."}
  </p>;
  const date = new Date(updated);
  const stale = Date.parse(sync.checkedAt) - date.getTime() > 48 * 3_600_000;
  return <div className="text-sm text-ink-muted">
    <p>Last updated <time dateTime={updated}>{date.toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</time></p>
    {stale && <p className="mt-1">The last successful sync was more than 48 hours ago. Check the original posting for current availability.</p>}
  </div>;
}

export function LiveJobsEmpty({ filtered }: { filtered: boolean }) {
  return <div>
    <EmptyState message={filtered ? "No live jobs match these filters. Try broadening your search." :
      "No live jobs are available yet. Eligible listings will appear after a successful sync."}
      action={{ href: "/jobs#save-job-link", label: "Save a job link" }} />
    <Link href="/jobs#suggest-company" className={`${linkClass} inline-flex min-h-[44px] items-center`}>Suggest a company</Link>
  </div>;
}
