import Link from "next/link";
import { WorkspaceLink } from "../../components/workspace-link";
import { linkClass } from "../../components/form-feedback";
import { TrackApplication } from "../../components/track-application";
import { AdzunaAttribution, JobPostingLinks, jobFreshness, providerLabel } from "./live-job-source";
import type { CampusJob } from "./placement-api";

export function LiveJobCard({ job }: { job: CampusJob }) {
  const { id, title, cell, provider, description, company, requiredSkills, preferredSkills, minimumExperienceYears,
    location, workMode, employmentType, postingDate, closingDate, applicationUrl } = job;
  const source = job.sourceKind === "practice" ? "Practice job" : cell?.name ?? `via ${providerLabel(job)}`;
  return <>
    <p className="break-words text-sm text-ink-muted">{source} · {company || "Company unspecified"}</p>
    <AdzunaAttribution provider={provider} />
    <h3 data-shared-source={`job:campus:${id}`} className="wrap-anywhere text-lg font-semibold"><Link className={linkClass} href={`/placement/live/${id}`}>{title}</Link></h3>
    <p className="text-sm">{[location, workMode, employmentType].filter(Boolean).join(" · ") || "Location and work details unspecified"}</p>
    <p className="text-sm">{postingDate && `Posted ${postingDate.slice(0, 10)}`}{postingDate && closingDate && " · "}
      {closingDate && `Closes ${closingDate.slice(0, 10)} UTC`}</p>
    {job.lastCheckedAt && <p className="text-sm text-ink-muted"><time dateTime={job.lastCheckedAt}>{jobFreshness(job.lastCheckedAt)}</time></p>}
    {(requiredSkills.length > 0 || preferredSkills.length > 0) && <p className="wrap-anywhere text-sm">
      Skills: {[...requiredSkills, ...preferredSkills].join(", ")}
    </p>}
    <details className="my-2">
      <summary className="cursor-pointer font-medium">View job requirements</summary>
      <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{job.sourceKind === "provider" ? description.slice(0, 600) : description}</p>
      <p className="mt-2">Required: {requiredSkills.join(", ") || "Unspecified"}</p>
      <p>Preferred: {preferredSkills.join(", ") || "Unspecified"}</p>
      <p>Minimum experience: {minimumExperienceYears === null ? "Unspecified" : `${minimumExperienceYears} years`}</p>
    </details>
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      <WorkspaceLink className={linkClass} sharedKey={`job:campus:${id}`} href={`/compare?jobSource=campus&jobId=${id}`}>Compare with {title}</WorkspaceLink>
      <Link className={linkClass} href={`/compare/workspace?jobId=${id}`}>Compare alongside other jobs</Link>
    </div>
    <JobPostingLinks {...job} applicationUrl={applicationUrl} />
    <TrackApplication jobId={id} jobSource="campus" />
  </>;
}
