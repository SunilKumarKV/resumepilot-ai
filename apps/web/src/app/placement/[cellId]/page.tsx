import { EmptyState } from "../../../components/ui/empty-state";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountLayout } from "../../../components/account-layout";
import { linkClass } from "../../../components/form-feedback";
import { placementRequest } from "../placement-api";
import type { Membership } from "../placement-api";
import type { SharedListing } from "../shared-summary";
import { CoordinatorWorkspace } from "./coordinator";

export const metadata: Metadata = { title: "Coordinator workspace" };

export default async function CoordinatorPage({ params }: { params: Promise<{ cellId: string }> }) {
  const { cellId } = await params;
  const base = `/placement/cells/${encodeURIComponent(cellId)}`;
  const [memberships, jobs, invites, students, reports] = await Promise.all([
    placementRequest("/placement/memberships"), ...["jobs", "invitations", "students", "reports"].map((path) => placementRequest(`${base}/${path}`)),
  ]);
  if ([jobs, invites, students, reports].some((response) => response?.status === 404)) notFound();
  if (!memberships?.ok || !jobs?.ok || !invites?.ok || !students?.ok || !reports?.ok) {
    return <AccountLayout title="Placement Cell"><p role="alert">The coordinator workspace could not be loaded. Refresh to retry.</p></AccountLayout>;
  }
  const cells: Membership[] = await memberships.json();
  const cell = cells.find(({ cell, role }) => cell.id === cellId && role === "coordinator")?.cell;
  if (!cell) notFound();
  const shared: SharedListing[] = await reports.json();
  return (
    <AccountLayout title={cell.name} wide>
      <Link className={linkClass} href="/placement">Back to Placement Cell</Link>
      <section className="mt-6 space-y-3" aria-labelledby="shared-title">
        <h2 id="shared-title" className="text-xl font-semibold">Reports shared with this cell</h2>
        {!shared.length && <EmptyState message="No students have shared reports with this cell." action={{ label: "View student memberships", href: "#student-memberships" }} />}
        <ul className="space-y-2">
          {shared.map(({ id, jobTitle, score }) => <li key={id}>
            <Link className={linkClass} prefetch={false} href={`/placement/${cell.id}/reports/${id}`}>Open shared report for {jobTitle}</Link>
            <span className="ml-2">{score === null ? "Insufficient job requirements" : `${score}%`}</span>
          </li>)}
        </ul>
      </section>
      <CoordinatorWorkspace cellId={cell.id} initialJobs={await jobs.json()} initialInvites={await invites.json()}
        initialStudents={await students.json()} loadedAt={new Date().toISOString()} />
    </AccountLayout>
  );
}
