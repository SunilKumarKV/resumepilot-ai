import type { Metadata } from "next";
import Link from "next/link";
import { RetryPanel } from "../../components/retry-panel";
import { AccountLayout } from "../../components/account-layout";
import { linkClass } from "../../components/form-feedback";
import { placementRequest } from "./placement-api";
import type { CampusJob, Membership } from "./placement-api";

export const metadata: Metadata = { title: "Placement Cell" };

export default async function PlacementPage({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const { after } = await searchParams;
  const cursor = typeof after === "string" ? `?after=${encodeURIComponent(after)}` : "";
  const [memberships, listings] = await Promise.all([
    placementRequest("/placement/memberships"), placementRequest(`/live-jobs${cursor}`),
  ]);
  if (!memberships?.ok || !listings?.ok) return (
    <AccountLayout title="Placement Cell"><RetryPanel message="Placement information could not be loaded." /></AccountLayout>
  );
  const cells: Membership[] = await memberships.json();
  const { listings: jobs, next }: { listings: CampusJob[]; next: string | null } = await listings.json();

  return (
    <AccountLayout title="Placement Cell" wide>
      {cells.length ? (
        <ul className="space-y-2">
          {cells.map(({ cell, role }) => <li key={cell.id}>
            {role === "coordinator"
              ? <Link className={linkClass} href={`/placement/${cell.id}`}>Manage {cell.name}</Link>
              : <p>{cell.name} · Student member</p>}
          </li>)}
        </ul>
      ) : <p>Ask your placement coordinator for an invitation to join your campus.</p>}
      <h2 id="live-jobs" className="mt-6 text-xl font-semibold">Live Jobs</h2>
      {!jobs.length && <p className="mt-2">No published campus jobs are available to you. <Link href="/jobs" className={linkClass}>Paste a job description</Link> to compare.</p>}
      <ul className="mt-3 space-y-3">
        {jobs.map(({ id, title, cell, description, company, requiredSkills, preferredSkills, minimumExperienceYears, location, workMode, employmentType, postingDate, closingDate, applicationUrl }) => (
          <li key={id} className="rounded-lg border border-stone-300 p-4">
            <p className="text-sm text-slate-700">{cell.name} · {company || "Company unspecified"}</p>
            <h3 className="text-lg font-semibold">{title}</h3>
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
            <Link className={linkClass} href={`/compare?jobSource=campus&jobId=${id}`}>Compare with {title}</Link>
            {applicationUrl && <a className={`${linkClass} ml-4`} href={applicationUrl} target="_blank" rel="noopener noreferrer">
              Apply on source
            </a>}
          </li>
        ))}
      </ul>
      <nav aria-label="Live jobs pages" className="mt-3 flex gap-4">
        {cursor && <Link className={linkClass} href="/placement#live-jobs">First page</Link>}
        {next && <Link className={linkClass} href={`/placement?after=${next}#live-jobs`}>Next page</Link>}
      </nav>
    </AccountLayout>
  );
}
