import { redirectExpiredSession } from "../../lib/expired-session";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { inputClass } from "../../components/form-feedback";
import { LiveFilters, readFilters } from "../placement/live-filters";
import { RetryPanel } from "../../components/retry-panel";
import { AccountLayout } from "../../components/account-layout";
import { LiveJobsEmpty, LiveJobsFreshness, type LiveSyncStatus } from "../placement/live-job-status";
import { LiveJobCard } from "../placement/live-job-card";
import type { CampusJob } from "../placement/placement-api";
import { jobActionClass, JobsNavigation } from "./jobs-navigation";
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
  const searchParamsString = new URLSearchParams({ ...params, page }).toString();
  const recommendationQuery = new URLSearchParams({ ...filters, ...(resumeId && { resumeId }) });
  const clearHref = `/jobs?${new URLSearchParams({ sort, ...(resumeId && { resumeId }) })}#live-jobs`;
  const [jobs, catalog, campus, external, matchOptions, syncStatus] = await Promise.all([
    fetch(`${origin}/jobs`, options).catch(() => null),
    fetch(`${origin}/job-catalog`, options).catch(() => null),
    sort === "match" && !resumeId ? null : fetch(`${origin}/live-jobs?${searchParamsString}`, options).catch(() => null),
    fetch(`${origin}/saved-external-jobs`, options).catch(() => null),
    fetch(`${origin}/live-recommendations/options`, options).catch(() => null),
    fetch(`${origin}/live-jobs/status`, options).catch(() => null),
  ]);

  if (jobs?.status === 401 || catalog?.status === 401 || campus?.status === 401) await redirectExpiredSession();
  const saved: JobListing[] | null = jobs?.ok ? await jobs.json() : null;
  const samples: JobListing[] = catalog?.ok ? await catalog.json() : [];
  const discovery: { listings: CampusJob[]; nextPage?: number | null } | null = campus?.ok ? await campus.json() : null;
  const liveJobs = discovery?.listings ?? null;
  const sync: LiveSyncStatus | undefined = syncStatus?.ok ? await syncStatus.json() : undefined;
  const resumes: { id: string; fileName: string }[] = matchOptions?.ok ? (await matchOptions.json()).resumes : [];
  const { jobId, sampleId } = query;
  const selected = saved?.find(({ id }) => id === jobId) ?? samples.find(({ id }) => id === sampleId);
  const missingSelection = !selected &&
    ((typeof jobId === "string" && jobs?.ok) || (typeof sampleId === "string" && catalog?.ok));
  const sample = Boolean(selected && selected.id === sampleId && selected.id !== jobId);
  const detail = selected ? await fetch(`${origin}/${sample ? "job-catalog" : "jobs"}/${selected.id}`, options).catch(() => null) : null;
  if (detail?.status === 401) await redirectExpiredSession();
  const externalJobs = external?.ok ? await external.json() as ExternalJob[] : null;
  const initialJob = detail?.ok ? await detail.json() as Job : undefined;
  return (
    <AccountLayout title="Jobs" wide>
      <JobsNavigation recommendations={`/recommendations/live?${recommendationQuery}`} />
      <section aria-labelledby="live-jobs" className="mb-5 space-y-3">
        <h2 id="live-jobs" className="text-xl font-semibold">Live Jobs</h2>
        <LiveJobsFreshness sync={sync} />
        <form key={searchParamsString} action="/jobs#live-jobs">
          {(resumes.length > 0 || sort === "match") && <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0">Sort results
              <select className={inputClass} name="sort" defaultValue={sort}>
                <option value="newest">Newest</option><option value="match">Best match</option>
              </select>
            </label>
            <label className="min-w-0">Resume for best match
              <select className={inputClass} name="resumeId" defaultValue={resumeId}>
                <option value="">Choose a reviewed resume</option>
                {resumeId && !resumes.some(({ id }) => id === resumeId) && <option value={resumeId} disabled>Selected resume unavailable</option>}
                {resumes.map(({ id, fileName }) => <option key={id} value={id}>{fileName}</option>)}
              </select>
            </label>
          </div>}
          <LiveFilters filters={filters} />
        </form>
        {sort === "match" && (!resumeId || campus?.status === 404) ? <div>
          <p role="status">{resumes.length ? "Choose an available reviewed resume to sort by match." : "Review a resume to sort jobs by match."}</p>
          {!resumes.length && <Link className={jobActionClass} href="/resumes">Review a resume</Link>}
        </div> : liveJobs === null ? (campus?.status === 400 || campus?.status === 422 ? <div>
          <p role="alert">Some filters could not be used. Check the values and search again.</p>
          <Link className={jobActionClass} href={clearHref}>Clear filters</Link>
        </div> : <RetryPanel message="Live jobs could not be loaded." />) :
          liveJobs.length ? <ul className="grid gap-3 lg:grid-cols-2">
            {liveJobs.map((job) => <li key={job.id} className="min-w-0 rounded-xl border border-border p-4"><LiveJobCard job={job} /></li>)}
          </ul> : Number(page) > 1 ? <p>No jobs on this page. Go back to see earlier results.</p> : <LiveJobsEmpty filtered={sync?.hasEligibleListings !== false && Object.values(filters).some(Boolean)} clearHref={clearHref} />}
        <nav aria-label="Live job pages" className="flex flex-wrap gap-3">
          {Number(page) > 1 && <Link className={jobActionClass} href={`/jobs?${new URLSearchParams({ ...params, page: String(Number(page) - 1) })}#live-jobs`}>Previous page</Link>}
          {discovery?.nextPage && <Link className={jobActionClass} href={`/jobs?${new URLSearchParams({ ...params, page: String(discovery.nextPage) })}#live-jobs`}>Next page</Link>}
        </nav>
        <div className="flex flex-wrap gap-x-5">
          <Link href="/placement#live-jobs" className={jobActionClass}>Saved searches and semantic search</Link>
          <Link href="/compare" className={jobActionClass}>Compare a resume and job</Link>
        </div>
      </section>
      <section id="saved-jobs" aria-labelledby="private-jobs-title" className="scroll-mt-24 border-t border-border pt-5">
        <h2 id="private-jobs-title" className="mb-4 text-xl font-semibold">Private saved jobs</h2>
        {missingSelection || detail?.status === 404 ? <p role="alert">This saved job is no longer available.</p>
          : selected && !detail?.ok && <RetryPanel message="The selected job could not be opened." />}
        <JobsWorkspace key={typeof jobId === "string" ? jobId : typeof sampleId === "string" ? sampleId : "jobs"}
          initialJobs={saved} samples={samples} initialJob={initialJob} initialSample={sample} />
        <SavedExternalJobs initial={externalJobs} />
        <SuggestCompany />
      </section>
    </AccountLayout>
  );
}
