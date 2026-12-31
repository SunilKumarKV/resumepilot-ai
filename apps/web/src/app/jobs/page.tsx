import { redirectExpiredSession } from "../../lib/expired-session";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { inputClass, linkClass } from "../../components/form-feedback";
import { LiveFilters, readFilters } from "../placement/live-filters";
import { RetryPanel } from "../../components/retry-panel";
import { AccountLayout } from "../../components/account-layout";
import { LiveJobsEmpty, LiveJobsFreshness, type LiveSyncStatus } from "../placement/live-job-status";
import { LiveJobCard } from "../placement/live-job-card";
import type { CampusJob } from "../placement/placement-api";
import { JobsWorkspace } from "./jobs-workspace";
import { SuggestCompany } from "./suggest-company";
import { SavedExternalJobs, type ExternalJob } from "./saved-external-jobs";
import type { Job, JobListing } from "./job-form";

export const metadata: Metadata = { title: "Jobs" };

export default async function JobsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const options = {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store" as const,
  };
  const origin = apiOrigin();
  const query = await searchParams;
  const filters = readFilters(query);
  const sort = query.sort === "match" ? "match" : "newest";
  const resumeId = typeof query.resumeId === "string" ? query.resumeId : "";
  const page = typeof query.page === "string" ? query.page : "1";
  const params = { ...filters, sort, ...(resumeId && { resumeId }) };
  const [jobs, catalog, campus, external, matchOptions, syncStatus] = await Promise.all([
    fetch(`${origin}/jobs`, options).catch(() => null),
    fetch(`${origin}/job-catalog`, options).catch(() => null),
    fetch(`${origin}/live-jobs?${new URLSearchParams({ ...params, page })}`, options).catch(() => null),
    fetch(`${origin}/saved-external-jobs`, options).catch(() => null),
    fetch(`${origin}/live-recommendations/options`, options).catch(() => null),
    fetch(`${origin}/live-jobs/status`, options).catch(() => null),
  ]);

  if (jobs?.status === 401 || catalog?.status === 401 || campus?.status === 401) await redirectExpiredSession();
  if (!jobs?.ok || !catalog?.ok) {
    return (
      <AccountLayout title="Jobs" wide>
        <RetryPanel message="The jobs workspace could not be loaded." />
      </AccountLayout>
    );
  }

  const saved: JobListing[] = await jobs.json();
  const samples: JobListing[] = await catalog.json();
  const discovery: { listings: CampusJob[]; nextPage?: number | null } | null = campus?.ok ? await campus.json() : null;
  const liveJobs = discovery?.listings ?? null;
  const sync: LiveSyncStatus | undefined = syncStatus?.ok ? await syncStatus.json() : undefined;
  const resumes: { id: string; fileName: string }[] = matchOptions?.ok ? (await matchOptions.json()).resumes : [];
  const { jobId, sampleId } = query;
  const selected = saved.find(({ id }) => id === jobId) ?? samples.find(({ id }) => id === sampleId);
  const sample = Boolean(selected && selected.id === sampleId && selected.id !== jobId);
  const detail = selected ? await fetch(`${origin}/${sample ? "job-catalog" : "jobs"}/${selected.id}`, options).catch(() => null) : null;
  if (detail?.status === 401) await redirectExpiredSession();
  const externalJobs = external?.ok ? await external.json() as ExternalJob[] : null;
  const initialJob = detail?.ok ? await detail.json() as Job : undefined;
  return (
    <AccountLayout title="Jobs" wide>
      <section aria-labelledby="live-jobs" className="mb-5 space-y-3">
        <h2 id="live-jobs" className="text-xl font-semibold">Live Jobs</h2>
        <LiveJobsFreshness sync={sync} />
        <form action="/jobs">
          {resumes.length > 0 && <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0">Sort results
              <select className={inputClass} name="sort" defaultValue={sort}>
                <option value="newest">Newest</option><option value="match">Best match</option>
              </select>
            </label>
            <label className="min-w-0">Resume for best match
              <select className={inputClass} name="resumeId" defaultValue={resumeId}>
                <option value="">Choose a reviewed resume</option>
                {resumes.map(({ id, fileName }) => <option key={id} value={id}>{fileName}</option>)}
              </select>
            </label>
          </div>}
          <LiveFilters filters={filters} />
        </form>
        {liveJobs === null ? (campus && (campus.status === 400 || campus.status === 404 || campus.status === 422)
          ? <p role="alert">Check your filters. Best match needs a reviewed resume.</p>
          : <RetryPanel message="Live jobs could not be loaded." />) :
          liveJobs.length ? <ul className="grid gap-3 lg:grid-cols-2">
            {liveJobs.map((job) => <li key={job.id} className="min-w-0 rounded-xl border border-border p-4"><LiveJobCard job={job} /></li>)}
          </ul> : <LiveJobsEmpty filtered={sync?.hasEligibleListings !== false && Object.values(filters).some(Boolean)} />}
        <nav aria-label="Live job pages" className="flex flex-wrap gap-3">
          {Number(page) > 1 && <Link className={linkClass} href={`/jobs?${new URLSearchParams({ ...params, page: String(Number(page) - 1) })}#live-jobs`}>Previous page</Link>}
          {discovery?.nextPage && <Link className={linkClass} href={`/jobs?${new URLSearchParams({ ...params, page: String(discovery.nextPage) })}#live-jobs`}>Next page</Link>}
        </nav>
        <Link href="/placement#live-jobs" className="inline-block font-semibold text-link underline underline-offset-4">Browse live jobs</Link>
      </section>
      <Link href="/compare" className="mb-5 inline-block font-semibold text-link underline underline-offset-4">Compare a resume and job</Link>
      <SavedExternalJobs initial={externalJobs} />
      <SuggestCompany />
      <JobsWorkspace key={initialJob?.id} initialJobs={saved} samples={samples} initialJob={initialJob} initialSample={sample} />
    </AccountLayout>
  );
}
