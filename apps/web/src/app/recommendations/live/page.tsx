import { EmptyState } from "../../../components/ui/empty-state";
import { TrackApplication } from "../../../components/track-application";
import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceLink } from "../../../components/workspace-link";
import { AccountLayout } from "../../../components/account-layout";
import { inputClass, linkClass } from "../../../components/form-feedback";
import { RetryPanel } from "../../../components/retry-panel";
import { LiveFilters, readFilters } from "../../placement/live-filters";
import { placementRequest } from "../../placement/placement-api";
import type { CareerProfile } from "../../profile/profile-form";

export const metadata: Metadata = { title: "Live recommendations" };

type Options = { resumes: { id: string; fileName: string }[]; profile: CareerProfile };
type Results = {
  eligibleCount: number; scorableCount: number; nextPage: number | null;
  matches: {
    id: string; title: string; company: string | null; source: string; postingDate: string | null;
    applicationUrl: string | null; score: number; strongestMatches: string[];
    matchingPreferences: string[]; priorityGap: { requirement: string; reason: string; nextStep: string } | null;
  }[];
};

export default async function LiveRecommendationsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const options = await placementRequest("/live-recommendations/options");
  if (!options?.ok) return <AccountLayout title="Live recommendations">
    <RetryPanel message="Recommendation options could not be loaded." />
  </AccountLayout>;

  const { resumes, profile }: Options = await options.json();
  const filters = {
    roles: profile.targetRoles.join("; "),
    location: profile.preferredLocations.join("; "),
    workMode: profile.preferredWorkModes.join("; "),
    employmentType: profile.preferredEmploymentTypes.join("; "),
    ...readFilters(query),
  };
  const resumeId = typeof query.resumeId === "string" ? query.resumeId : "";
  const page = typeof query.page === "string" ? query.page : "1";
  const params = { ...filters, resumeId };
  const result = resumeId ? await placementRequest(`/live-recommendations?${new URLSearchParams({ ...params, page })}`) : undefined;
  const data: Results | undefined = result?.ok ? await result.json() : undefined;

  return (
    <AccountLayout title="Live recommendations" wide>
      <p className="text-sm text-ink-muted">Your saved preferences fill the initial search. Changes here apply only to this search.</p>
      <Link href="/recommendations" className={linkClass}>Practice recommendations</Link>
      {!resumes.length && <EmptyState message="No reviewed resume is available." action={{ label: "Review a resume", href: "/resumes" }} />}
      {resumes.length > 0 && <form action="/recommendations/live" className="mt-4">
        <label className="font-medium">Reviewed resume
          <select name="resumeId" required className={inputClass} defaultValue={resumeId}>
            <option value="">Choose a resume</option>
            {resumes.map(({ id, fileName }) => <option key={id} value={id}>{fileName}</option>)}
          </select>
        </label>
        <LiveFilters filters={filters} roles />
      </form>}
      {resumeId && !data && (result && result.status < 500 ?
        <p role="alert" className="mt-4">Choose an available reviewed resume and check your filters.</p> :
        <RetryPanel message="Live recommendations could not be loaded." />)}
      {data && <section className="mt-5" aria-label="Ranked live jobs">
        {!data.eligibleCount ? <EmptyState message="No eligible live jobs match these filters." action={{ label: "Browse Live Jobs", href: "/placement#live-jobs" }} /> :
          !data.scorableCount ? <EmptyState message="Eligible listings do not provide enough requirements to calculate a match." action={{ label: "Browse Live Jobs", href: "/placement#live-jobs" }} /> :
            <p>{data.scorableCount} scorable of {data.eligibleCount} eligible listings</p>}
        {data.matches.length > 0 && <ul className="space-y-3">
          {data.matches.map((job) => <li key={job.id} className="mt-3 rounded-xl border border-border p-4">
            <h2 data-shared-source={`job:campus:${job.id}`} className="font-semibold">{job.title} · {job.score}% match</h2>
            {job.source.startsWith("Adzuna:") && <a className={`${linkClass} inline-flex min-h-[23px] min-w-[116px] items-center`} href="https://www.adzuna.co.uk/" target="_blank" rel="noopener noreferrer">Adzuna</a>}
            <p>{job.source}{job.company ? ` · ${job.company}` : ""}{job.postingDate ? ` · Posted ${job.postingDate.slice(0, 10)}` : ""}</p>
            <p>Matched requirements: {job.strongestMatches.join(", ") || "None evidenced"}</p>
            {job.priorityGap && <p>Top gap: {job.priorityGap.requirement} · {job.priorityGap.reason} {job.priorityGap.nextStep}</p>}
            <p>Matching saved preferences: {job.matchingPreferences.join(", ") || "None"}</p>
            <WorkspaceLink className={linkClass} sharedKey={`job:campus:${job.id}`} href={`/compare?${new URLSearchParams({ jobId: job.id, jobSource: "campus", resumeId })}`}>Compare {job.title}</WorkspaceLink>
            <Link className={`${linkClass} ml-3`} href={`/compare/workspace?${new URLSearchParams({ jobId: job.id, resumeId })}`}>Compare alongside other jobs</Link>
            {job.applicationUrl && <a className={`${linkClass} ml-3`} href={job.applicationUrl} target="_blank" rel="noopener noreferrer">Apply on source</a>}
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
