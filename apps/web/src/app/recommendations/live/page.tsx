import { showSampleContent } from "../../../../site-config";
import { EmptyState } from "../../../components/ui/empty-state";
import { jobActionClass, JobsNavigation } from "../../jobs/jobs-navigation";
import { TrackApplication } from "../../../components/track-application";
import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceLink } from "../../../components/workspace-link";
import { AccountLayout } from "../../../components/account-layout";
import { inputClass, linkClass } from "../../../components/form-feedback";
import { RetryPanel } from "../../../components/retry-panel";
import { LiveFilters, readFilters } from "../../placement/live-filters";
import { placementRequest } from "../../placement/placement-api";
import { AdzunaAttribution, JobPostingLinks, ListingCheck, providerLabel, type JobAlternate, type JobOrigin, type ListingFreshness } from "../../placement/live-job-source";
import { LiveJobsEmpty, LiveJobsFreshness, type LiveSyncStatus } from "../../placement/live-job-status";
import type { CareerProfile } from "../../profile/profile-form";

export const metadata: Metadata = { title: "Live recommendations" };

type Options = { resumes: { id: string; fileName: string }[]; profile: CareerProfile; showPracticeJobs: boolean };
type Results = {
  eligibleCount: number; scorableCount: number; nextPage: number | null;
  matches: (JobOrigin & {
    id: string; title: string; company: string | null; source: string; postingDate: string | null;
    sourceKind: "provider" | "campus" | "practice"; alternates?: JobAlternate[]; lastCheckedAt: string | null; freshness?: ListingFreshness;
    location: string | null; workMode: string | null; employmentType: string | null; closingDate: string | null;
    requiredSkills: string[]; preferredSkills: string[];
    applicationUrl: string | null; score: number; strongestMatches: string[];
    matchingPreferences: string[]; priorityGap: { requirement: string; reason: string; nextStep: string } | null;
  })[];
};

export default async function LiveRecommendationsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const [options, syncStatus] = await Promise.all([
    placementRequest("/live-recommendations/options"), placementRequest("/live-jobs/status"),
  ]);
  if (!options?.ok) return <AccountLayout title="Live recommendations">
    <JobsNavigation />
    <RetryPanel message="Recommendation options could not be loaded." />
  </AccountLayout>;

  const { resumes, profile, showPracticeJobs }: Options = await options.json();
  const sync: LiveSyncStatus | undefined = syncStatus?.ok ? await syncStatus.json() : undefined;
  const filters = {
    roles: profile.targetRoles.join("; "),
    location: profile.preferredLocations.join("; "),
    workMode: profile.preferredWorkModes.join("; "),
    employmentType: profile.preferredEmploymentTypes.join("; "),
    ...readFilters(query),
  };
  const resumeId = typeof query.resumeId === "string" ? query.resumeId : "";
  const page = typeof query.page === "string" ? query.page : "1";
  const sort = query.sort === "newest" ? "newest" : "match";
  const params = { ...filters, resumeId, sort };
  const searchParamsString = new URLSearchParams({ ...params, page }).toString();
  const clearHref = `/recommendations/live?${new URLSearchParams({ resumeId, sort, roles: "", location: "", workMode: "", employmentType: "" })}`;
  const jobsHref = `/jobs?${new URLSearchParams({ ...filters, ...(resumeId && { resumeId }) })}#live-jobs`;
  const selectedResume = resumes.some(({ id }) => id === resumeId);
  const result = selectedResume ? await placementRequest(`/live-recommendations?${searchParamsString}`) : undefined;
  const data: Results | undefined = result?.ok ? await result.json() : undefined;

  return (
    <AccountLayout title="Live recommendations" wide>
      <JobsNavigation liveJobs={jobsHref} recommendations={`/recommendations/live?${searchParamsString}`} />
      <LiveJobsFreshness sync={sync} />
      <p className="text-sm text-ink-muted">Your saved preferences fill the initial search. Changes here apply only to this search.</p>
      {showSampleContent() && showPracticeJobs && <Link href="/recommendations?practice=true" className={linkClass}>Practice recommendations</Link>}
      {!resumes.length && <EmptyState message="No reviewed resume is available." action={{ label: "Review a resume", href: "/resumes" }} />}
      {resumes.length > 0 && <form key={searchParamsString} action="/recommendations/live" className="mt-4">
        <label className="font-medium">Reviewed resume
          <select name="resumeId" required className={inputClass} defaultValue={resumeId}>
            <option value="">Choose a resume</option>
            {resumeId && !selectedResume && <option value={resumeId} disabled>Selected resume unavailable</option>}
            {resumes.map(({ id, fileName }) => <option key={id} value={id}>{fileName}</option>)}
          </select>
        </label>
        <label className="font-medium">Sort results
          <select name="sort" className={inputClass} defaultValue={sort}>
            <option value="match">Best match</option><option value="newest">Newest</option>
          </select>
        </label>
        <LiveFilters filters={filters} roles />
      </form>}
      {resumes.length > 0 && (!resumeId || !selectedResume || result?.status === 404 || result?.status === 422) && <p role="status" className="mt-4">
        {resumeId ? "Choose another reviewed resume or review this resume again." : "Choose a reviewed resume to find matches."}
        {resumeId && <Link className={`${jobActionClass} ml-2`} href="/resumes">Review a resume</Link>}
      </p>}
      {selectedResume && !data && (result?.status === 400 ? <div className="mt-4">
        <p role="alert">Some recommendation filters could not be used. Check the values and search again.</p>
        <Link className={jobActionClass} href={clearHref}>Clear filters</Link>
      </div> : result?.status !== 404 && result?.status !== 422 && <RetryPanel message="Live recommendations could not be loaded." />)}
      {data && <section className="mt-5" aria-label="Ranked live jobs">
        {!data.eligibleCount ? <LiveJobsEmpty clearHref={clearHref} filtered={sync?.hasEligibleListings !== false && Object.values(filters).some(Boolean)} /> :
          !data.scorableCount ? <EmptyState message="Eligible listings do not provide enough requirements to calculate a match." action={{ label: "Browse Live Jobs", href: jobsHref }} /> :
            <p>{data.scorableCount} scorable of {data.eligibleCount} eligible listings</p>}
        {data.matches.length > 0 && <ul className="space-y-3">
          {data.matches.map((job) => <li key={job.id} className="mt-3 rounded-xl border border-border p-4">
            <h2 data-shared-source={`job:campus:${job.id}`} className="font-semibold">{job.title} · {job.score}% match</h2>
            <AdzunaAttribution provider={job.provider} />
            <p className="wrap-anywhere">{job.sourceKind === "practice" ? "Practice job" :
              job.sourceKind === "provider" ? `via ${providerLabel(job)}` : job.source}
              {job.company ? ` · ${job.company}` : ""}{job.postingDate ? ` · Posted ${job.postingDate.slice(0, 10)}` : ""}</p>
            <p>{[job.location, job.workMode, job.employmentType].filter(Boolean).join(" · ")}</p>
            <ListingCheck {...job} />
            {(job.requiredSkills.length > 0 || job.preferredSkills.length > 0) && <p className="wrap-anywhere">
              Skills: {[...job.requiredSkills, ...job.preferredSkills].join(", ")}
            </p>}
            <p>Matched requirements: {job.strongestMatches.join(", ") || "None evidenced"}</p>
            {job.priorityGap && <p>Top gap: {job.priorityGap.requirement} · {job.priorityGap.reason} {job.priorityGap.nextStep}</p>}
            <p>Matching saved preferences: {job.matchingPreferences.join(", ") || "None"}</p>
            <WorkspaceLink className={jobActionClass} sharedKey={`job:campus:${job.id}`} href={`/compare?${new URLSearchParams({ jobId: job.id, jobSource: "campus", resumeId })}`}>Compare {job.title}</WorkspaceLink>
            <Link className={`${jobActionClass} ml-3`} href={`/compare/workspace?${new URLSearchParams({ jobId: job.id, resumeId })}`}>Compare alongside other jobs</Link>
            <JobPostingLinks {...job} cell={job.sourceKind === "campus"} />
            <TrackApplication jobId={job.id} jobSource="campus" />
          </li>)}
        </ul>}
        <nav aria-label="Recommendation pages" className="mt-4 flex gap-4">
          {Number(page) > 1 && <Link className={linkClass} href={`?${new URLSearchParams({ ...params, page: String(Number(page) - 1) })}`}>Previous page</Link>}
          {data.nextPage && <Link className={linkClass} href={`?${new URLSearchParams({ ...params, page: String(data.nextPage) })}`}>Next page</Link>}
        </nav>
      </section>}
    </AccountLayout>
  );
}
