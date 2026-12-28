import { publicOperator } from "../../components/public-information";
import { publicSite } from "../../../site-config";
import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { dashboardRequest } from "../dashboard/history-api";
import { AdminWorkspace } from "./workspace";
import { CompanySuggestionsQueue, type CompanySuggestion } from "./company-suggestions-queue";
import { JobSyncStatus, type JobSyncItem } from "./job-sync-status";
import { JobSourceCompanies, type Company } from "./job-source-companies";

export const metadata: Metadata = {
  title: "Platform operations",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const access = await dashboardRequest("/admin/access");
  const [boards, queue, sync, readiness, lag, attribution] = access?.ok ? await Promise.all([
    dashboardRequest("/admin/job-source-companies"), dashboardRequest("/admin/company-suggestions"), dashboardRequest("/admin/job-sync"), dashboardRequest("/admin/job-sync/readiness"), dashboardRequest("/admin/job-sync/embedding-lag"), dashboardRequest("/admin/job-sync/attribution"),
  ]) : [null, null, null, null, null, null];
  const checks = readiness?.ok ? await readiness.json() as Record<string, boolean> : null;
  const syncItems = sync?.ok ? await sync.json() as JobSyncItem[] : null;
  const suggestions = queue?.ok ? await queue.json() as CompanySuggestion[] : null;
  const waiting = lag?.ok ? (await lag.json() as { waiting: number | null }).waiting : null;
  const sources = attribution?.ok ? await attribution.json() as { source: string; label: string; requirements: string }[] : null;
  const companies = boards?.ok ? await boards.json() as Company[] : null;
  return <AccountLayout title="Platform operations" description="Account administration and service metrics." wide>
    {access?.status === 403 ? <p>Platform administrator access is required.</p>
      : access?.ok ? <><section className="mb-6 rounded-lg border border-border p-4" aria-labelledby="readiness-heading">
        <h2 id="readiness-heading" className="text-lg font-semibold">Production readiness</h2>
        {checks ? <ul>{Object.entries({ ...checks, "Public contact email": Boolean(publicOperator().email), "Indexing enabled": publicSite().indexable }).map(([name, ok]) => <li key={name}>{name} · {ok ? "OK" : "Needs attention"}</li>)}</ul>
          : <p>Readiness checks are unavailable.</p>}
        <p>Listings waiting for embeddings: {waiting ?? "Unavailable"}</p>
      </section>
      <section className="mb-6 rounded-lg border border-border p-4" aria-labelledby="attribution-heading">
        <h2 id="attribution-heading" className="text-lg font-semibold">Data source attribution</h2>
        {sources?.length ? <ul>{sources.map(({ source, label, requirements }) => <li key={source}><strong>{label}</strong> · {requirements}</li>)}</ul>
          : <p>{sources ? "No job sources are enabled." : "Source attribution is unavailable."}</p>}
      </section><AdminWorkspace /><JobSourceCompanies key={companies?.map(({ id }) => id).join(",")} initial={companies} /><CompanySuggestionsQueue initial={suggestions} /><JobSyncStatus initial={syncItems} /></> : <RetryPanel message="Platform access could not be checked." />}
  </AccountLayout>;
}
