import Link from "next/link";
import { AccountLayout } from "../../components/account-layout";
import { buttonClass, linkClass } from "../../components/form-feedback";
import { historyRequest, reportDate } from "./history-api";
import type { ReportSummary } from "./history-api";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const { cursor } = await searchParams;
  const pageCursor = typeof cursor === "string" ? cursor : undefined;
  const response = await historyRequest(pageCursor ? `?cursor=${encodeURIComponent(pageCursor)}` : "");
  return (
    <AccountLayout title="Dashboard" wide>
      <section aria-labelledby="saved-analyses-title">
        <h2 id="saved-analyses-title" className="text-xl font-semibold">Saved analyses</h2>
        {response?.ok
          ? <SavedReports page={await response.json()} hasCursor={Boolean(pageCursor)} />
          : (
            <p role="alert" className="mt-3">
              Saved analyses could not be loaded. <Link className={linkClass} href="/dashboard">Open newest reports</Link>
            </p>
          )}
      </section>
    </AccountLayout>
  );
}

function SavedReports({ page, hasCursor }: {
  page: { reports: ReportSummary[]; nextCursor: string | null }; hasCursor: boolean;
}) {
  if (!page.reports.length && !hasCursor) {
    return (
      <>
        <p className="my-4 text-slate-700">Save a comparison to see it here.</p>
        <Link href="/compare" className={buttonClass}>Open Compare</Link>
      </>
    );
  }

  return (
    <>
      {page.reports.length ? (
        <ul className="mt-3 divide-y divide-stone-200">
          {page.reports.map((report) => (
            <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <Link href={`/dashboard/${report.id}`} className={`${linkClass} wrap-anywhere`}>
                  {report.jobTitle}
                </Link>
                <p className="mt-1 wrap-anywhere text-sm text-slate-700">{report.resumeName}</p>
                <time className="text-sm text-slate-600" dateTime={report.createdAt}>
                  {reportDate.format(new Date(report.createdAt))} UTC
                </time>
              </div>
              <p className="font-semibold text-teal-800">{report.score === null ? "Insufficient job requirements" : `${report.score}%`}</p>
            </li>
          ))}
        </ul>
      ) : <p className="mt-3">No older reports.</p>}
      {(hasCursor || page.nextCursor) && (
        <nav aria-label="Saved analysis pages" className="mt-5 flex gap-4">
          {hasCursor && <Link className={linkClass} href="/dashboard">Newest reports</Link>}
          {page.nextCursor && (
            <Link className={linkClass} href={`/dashboard?cursor=${encodeURIComponent(page.nextCursor)}`}>Older reports</Link>
          )}
        </nav>
      )}
    </>
  );
}
