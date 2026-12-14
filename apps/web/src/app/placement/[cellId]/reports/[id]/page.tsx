import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountLayout } from "../../../../../components/account-layout";
import { linkClass } from "../../../../../components/form-feedback";
import { placementRequest } from "../../../placement-api";
import { SharedReportSummary } from "../../../shared-summary";

export const metadata: Metadata = { title: "Shared report" };

export default async function CoordinatorReportPage({ params }: { params: Promise<{ cellId: string; id: string }> }) {
  const { cellId, id } = await params;
  const response = await placementRequest(`/placement/cells/${encodeURIComponent(cellId)}/reports/${encodeURIComponent(id)}`);
  if (response?.status === 404) notFound();
  return (
    <AccountLayout title="Shared report" wide>
      <Link className={`${linkClass} mb-4 inline-block`} href={`/placement/${cellId}`}>Back to placement cell</Link>
      {response?.ok ? <SharedReportSummary summary={await response.json()} /> :
        <p role="alert">The shared report could not be loaded. Refresh to retry.</p>}
    </AccountLayout>
  );
}
