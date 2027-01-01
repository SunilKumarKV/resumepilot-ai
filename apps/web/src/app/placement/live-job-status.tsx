import Link from "next/link";
import { linkClass } from "../../components/form-feedback";
import { RetryPanel } from "../../components/retry-panel";
import { EmptyState } from "../../components/ui/empty-state";

const sourceStates = {
  never_synced: "Never synced", current: "Current", delayed: "Delayed", unavailable: "Unavailable",
};
export type LiveSyncStatus = {
  checkedAt: string; freshnessHours: number; hasEligibleListings?: boolean;
  sources: {
    source: string; label: string; state: keyof typeof sourceStates;
    lastAttemptAt: string | null; lastSuccessfulSyncAt: string | null; outcome: string | null;
  }[];
};

const utcTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
export function CheckedTime({ value }: { value: string }) {
  return <time dateTime={value}>{utcTime.format(new Date(value))} UTC</time>;
}

export function LiveJobsFreshness({ sync }: { sync?: LiveSyncStatus }) {
  return <section aria-label="Job source health" className="space-y-2 text-sm text-ink-muted">
    {!sync ? <RetryPanel message="Job source status could not be loaded." /> : !sync.sources.length
      ? <p>No external job sources are enabled.</p>
      : <>
        <p>Provider listings need a check within {sync.freshnessHours} hours for application links and alerts.</p>
        <ul className="space-y-2">
          {sync.sources.map((source) => <li key={source.source} className="wrap-anywhere">
            <strong className="text-ink">{source.label} · {sourceStates[source.state]}</strong>
            {source.lastSuccessfulSyncAt && <p>Last successful sync <CheckedTime value={source.lastSuccessfulSyncAt} /></p>}
            {source.state === "unavailable" && source.lastAttemptAt &&
              <p>Last attempt <CheckedTime value={source.lastAttemptAt} /> · {source.outcome === "partial" ? "Incomplete" : "Failed"}</p>}
          </li>)}
        </ul>
        {sync.sources.some(({ state }) => state === "unavailable") && <p>
          You can browse listings already checked while the source recovers.{" "}
          <Link className={`${linkClass} inline-flex min-h-11 items-center`} href="/jobs#save-job-link">Save an external posting</Link>
        </p>}
      </>}
  </section>;
}

export function LiveJobsEmpty({ filtered, clearHref = "/jobs#live-jobs" }: { filtered: boolean; clearHref?: string }) {
  return <div>
    <EmptyState message={filtered ? "No live jobs match these filters. Try broadening your search." :
      "No live jobs are available yet. Eligible listings will appear after a successful sync."}
      action={filtered ? { href: clearHref, label: "Clear filters" } : { href: "/jobs#save-job-link", label: "Save a job link" }} />
    {filtered && <Link href="/jobs#save-job-link" className={`${linkClass} mr-4 inline-flex min-h-11 items-center`}>Save a job link</Link>}
    <Link href="/jobs#suggest-company" className={`${linkClass} inline-flex min-h-[44px] items-center`}>Suggest a company</Link>
  </div>;
}
