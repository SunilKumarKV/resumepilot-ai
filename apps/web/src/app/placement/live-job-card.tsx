import Link from "next/link";
import { WorkspaceLink } from "../../components/workspace-link";
import { linkClass } from "../../components/form-feedback";
import { TrackApplication } from "../../components/track-application";
import type { CampusJob } from "./placement-api";

export function LiveJobCard({ job }: { job: CampusJob }) {
  const { id, title, cell, provider, description, company, requiredSkills, preferredSkills, minimumExperienceYears,
    location, workMode, employmentType, postingDate, closingDate, applicationUrl } = job;
  const companyBoard = provider?.startsWith("company:");
  const adzuna = provider?.startsWith("Adzuna:");
  return <>
    <p className="text-sm text-ink-muted">{cell?.name ?? (companyBoard ? "Company job board" : provider)} · {company || "Company unspecified"}</p>
    {adzuna && <a className={`${linkClass} inline-flex min-h-[23px] min-w-[116px] items-center`} href="https://www.adzuna.co.uk/" target="_blank" rel="noopener noreferrer">Adzuna</a>}
    <h3 data-shared-source={`job:campus:${id}`} className="text-lg font-semibold">{title}</h3>
    <p className="text-sm">{[location, workMode, employmentType].filter(Boolean).join(" · ") || "Location and work details unspecified"}</p>
    <p className="text-sm">{postingDate && `Posted ${postingDate.slice(0, 10)}`}{postingDate && closingDate && " · "}
      {closingDate && `Closes ${closingDate.slice(0, 10)} UTC`}</p>
    <details className="my-2">
      <summary className="cursor-pointer font-medium">View job requirements</summary>
      <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{description}</p>
      <p className="mt-2">Required: {requiredSkills.join(", ") || "Unspecified"}</p>
      <p>Preferred: {preferredSkills.join(", ") || "Unspecified"}</p>
      <p>Minimum experience: {minimumExperienceYears === null ? "Unspecified" : `${minimumExperienceYears} years`}</p>
    </details>
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      <WorkspaceLink className={linkClass} sharedKey={`job:campus:${id}`} href={`/compare?jobSource=campus&jobId=${id}`}>Compare with {title}</WorkspaceLink>
      <Link className={linkClass} href={`/compare/workspace?jobId=${id}`}>Compare alongside other jobs</Link>
      {applicationUrl && <a className={linkClass} href={applicationUrl} target="_blank" rel="noopener noreferrer">{companyBoard ? `View full posting on ${company || "the company site"}` : "Apply on source"}</a>}
    </div>
    {!!job.alternates?.length && <ul aria-label="Alternate posting links" className="space-y-1">
      {job.alternates.map(({ applicationUrl, provider: source }, index) => applicationUrl && <li key={`${applicationUrl}-${index}`}>
        <a className={linkClass} href={applicationUrl} target="_blank" rel="noopener noreferrer">
          {source?.startsWith("Adzuna:") ? "Adzuna" : "Alternate company posting"}
        </a>
      </li>)}
    </ul>}
    <TrackApplication jobId={id} jobSource="campus" />
  </>;
}
