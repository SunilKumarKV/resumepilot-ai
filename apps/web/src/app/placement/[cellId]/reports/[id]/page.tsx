import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountLayout } from "../../../../../components/account-layout";
import { ReportPrintButton } from "../../../../../components/report-print-button";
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
      <Link data-print-hide className={`${linkClass} mb-4 inline-block`} href={`/placement/${cellId}`}>Back to placement cell</Link>
      {response?.ok ? (
        <article data-print-report="shared" aria-label="Shared placement report">
          <h2 className="print-only">ResumePilot AI · Shared placement report</h2>
          <div data-print-hide className="mb-4"><ReportPrintButton /></div>
          <SharedReportSummary summary={await response.json()} />
        </article>
      ) :
        <p role="alert">The shared report could not be loaded. Refresh to retry.</p>}
    </AccountLayout>
  );
}
