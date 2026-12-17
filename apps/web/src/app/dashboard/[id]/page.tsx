import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountLayout } from "../../../components/account-layout";
import { buttonClass, linkClass } from "../../../components/form-feedback";
import { MatchResultView } from "../../../components/match-result";
import type { MatchResult } from "../../../components/match-result";
import { historyRequest, reportDate } from "../history-api";
import type { ReportSummary } from "../history-api";
import { ShareReport } from "./share-report";
import { ReportPrintButton } from "../../../components/report-print-button";
import { DownloadReport } from "./download-report";
import { DeleteReport } from "./delete-report";

type SavedReport = ReportSummary & {
  resumeId: string;
  jobId: string;
  canRunAgain: boolean;
  resumeArchived: boolean;
  snapshot: {
    result: MatchResult;
    requirements: {
      requiredSkills: string[];
      preferredSkills: string[];
      minimumExperienceYears: number | null;
      experienceNote: string | null;
    };
  };
};

export const metadata: Metadata = { title: "Saved analysis" };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const response = await historyRequest(`/${encodeURIComponent(id)}`);
  if (response?.status === 404) notFound();
  if (!response?.ok) {
    return (
      <AccountLayout title="Saved analysis" wide>
        <p role="alert">The saved analysis could not be loaded. Refresh to retry.</p>
      </AccountLayout>
    );
  }
  const report: SavedReport = await response.json();
  const { requirements } = report.snapshot;
  const comparison = new URLSearchParams({
    resumeId: report.resumeId, jobId: report.jobId, jobSource: report.jobSource,
  });
  return (
    <AccountLayout title="Saved analysis" wide>
      <article data-print-report="saved" aria-label="Saved report">
        <h2 className="print-only">ResumePilot AI · Saved analysis</h2>
        <p className="text-sm text-ink-muted">
          {report.practice ? "Practice comparison · " : report.jobSource === "campus" ? "Campus listing · " : "Private job description · "}
          Saved <time dateTime={report.createdAt}>{reportDate.format(new Date(report.createdAt))} UTC</time>
        </p>
        <div data-print-hide className="mt-4 flex flex-wrap items-center gap-4">
          <ReportPrintButton />
          <Link className={linkClass} href="/dashboard">Back to dashboard</Link>
          {report.canRunAgain ? (
            <Link href={`/compare?${comparison}`} className={buttonClass}>Run Again</Link>
          ) : report.resumeArchived ? (
            <Link href={`/resumes?resumeId=${encodeURIComponent(report.resumeId)}`} className={linkClass}>Open archived resume to restore it</Link>
          ) : <span className="text-sm text-ink-muted">The original job is unavailable. The saved requirements are below.</span>}
        </div>
        <div data-print-hide>
          <DownloadReport id={report.id} />
          <ShareReport id={report.id} />
        </div>
        <MatchResultView result={report.snapshot.result} />
        <section className="mt-5 rounded-lg border border-border p-4">
          <h2 className="font-semibold">Saved job requirements</h2>
          <dl className="mt-2 space-y-2 text-sm">
            <div><dt className="font-medium">Required skills</dt><dd>{requirements.requiredSkills.join(", ") || "Unspecified"}</dd></div>
            <div><dt className="font-medium">Preferred skills</dt><dd>{requirements.preferredSkills.join(", ") || "Unspecified"}</dd></div>
            <div>
              <dt className="font-medium">Minimum experience</dt>
              <dd>{requirements.minimumExperienceYears === null ? "Unspecified" : `${requirements.minimumExperienceYears} years`}</dd>
            </div>
            {requirements.experienceNote && <div><dt className="font-medium">Experience notes</dt><dd>{requirements.experienceNote}</dd></div>}
          </dl>
        </section>
        <div data-print-hide><DeleteReport id={report.id} /></div>
      </article>
    </AccountLayout>
  );
}
