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
import { DownloadReport } from "./download-report";
import { DeleteReport } from "./delete-report";

type SavedReport = ReportSummary & {
  resumeId: string;
  jobId: string;
  canRunAgain: boolean;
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
      <p className="text-sm text-slate-700">
        {report.practice ? "Practice comparison · " : report.jobSource === "campus" ? "Campus listing · " : "Private job description · "}
        Saved <time dateTime={report.createdAt}>{reportDate.format(new Date(report.createdAt))} UTC</time>
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Link className={linkClass} href="/dashboard">Back to dashboard</Link>
        {report.canRunAgain ? (
          <Link href={`/compare?${comparison}`} className={buttonClass}>Run Again</Link>
        ) : <span className="text-sm text-slate-600">The original job is unavailable. The saved requirements are below.</span>}
      </div>
      <DownloadReport id={report.id} />
      <ShareReport id={report.id} />
      <MatchResultView result={report.snapshot.result} />
      <section className="mt-5 rounded-lg border border-stone-200 p-4">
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
      <DeleteReport id={report.id} />
    </AccountLayout>
  );
}
