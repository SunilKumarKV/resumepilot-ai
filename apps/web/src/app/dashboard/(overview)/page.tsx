import { Reveal } from "../../../components/reveal";
import { FirstRunTour } from "./first-run-tour";
import { ReadinessCard } from "./readiness-card";
import { EmptyState } from "../../../components/ui/empty-state";
import { ArrowUpRight, BriefcaseBusiness, FileText } from "lucide-react";
import { buttonStyles } from "../../../components/ui/styles";
import type { Metadata } from "next";
import Link from "next/link";
import { RetryPanel } from "../../../components/retry-panel";
import { AccountLayout } from "../../../components/account-layout";
import { linkClass } from "../../../components/form-feedback";
import { dashboardRequest, historyRequest, reportDate } from "../history-api";
import { showSampleContent } from "../../../../site-config";
import { OnboardingChecklist } from "./onboarding-checklist";
import { ApplicationAnalyticsPanel } from "./application-analytics-panel";
import { Suspense } from "react";
import type { ReportSummary } from "../history-api";

export const metadata: Metadata = { title: "Dashboard" };

type NextAction = { kind: "upload" } | { kind: "review" | "compare" | "report"; id: string };
type Activity =
  | { kind: "resume"; id: string; title: string; date: string }
  | { kind: "application"; id: string; title: string; date: string; stage: keyof typeof stages; campusName: string | null };
type Summary = {
  counts: { resumes: number; savedAnalyses: number; liveApplications: number; practiceApplications: number };
  next: NextAction;
  activity: Activity[];
};

const stages = { to_apply: "To Apply", applied: "Applied", interview: "Interview", closed: "Closed" };
const sources = { private: "Private job description", campus: "Campus listing", sample: "Practice example" };

function nextStep(next: NextAction) {
  switch (next.kind) {
    case "report": return { heading: "Review your latest comparison", detail: "Revisit the saved score breakdown and prioritized gaps.", label: "Open latest report", href: `/dashboard/${next.id}` };
    case "compare": return { heading: "Compare your resume with a job", detail: "Choose a saved job or paste a description to see which requirements your resume supports.", label: "Start a comparison", href: `/compare?resumeId=${next.id}` };
    case "review": return { heading: "Review your resume analysis", detail: "Check the skills, projects, and experience extracted from your PDF.", label: "Review resume", href: `/resumes?resumeId=${next.id}#resume-analysis` };
    case "upload": return { heading: "Start with your resume", detail: "Upload a text-based PDF to review your skills and experience before comparing with a job.", label: "Upload a resume", href: "/resumes" };
  }
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ cursor?: string; tour?: string }> }) {
  const { cursor, tour } = await searchParams;
  const pageCursor = typeof cursor === "string" ? cursor : undefined;
  const summary = await dashboardRequest("/dashboard/summary");
  const overview: Summary | null = summary?.ok ? await summary.json() : null;
  const identity = dashboardRequest("/auth/me").then(async (response) => response?.ok ? await response.json() as { id: string } : null);
  const profile = dashboardRequest("/profile");
  const history = historyRequest(pageCursor ? `?cursor=${encodeURIComponent(pageCursor)}` : "");

  return (
    <AccountLayout title="Dashboard" wide>
      {overview && <Suspense fallback={null}>
        <DashboardTour identity={identity} eligible={overview.next.kind === "upload"} replay={tour === "replay"} />
      </Suspense>}
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:gap-5">
        {overview ? <Overview summary={overview} /> : <RetryPanel message="Your dashboard summary could not be loaded." />}
        <Suspense fallback={<DashboardPlaceholder label="Loading onboarding" />}>
          <Onboarding overview={overview} identity={identity} profile={profile} />
        </Suspense>
        <Suspense fallback={<DashboardPlaceholder label="Loading saved analyses" />}>
          <DashboardHistory history={history} hasCursor={Boolean(pageCursor)} />
        </Suspense>
        <Reveal as="div" className="min-w-0"><ApplicationAnalyticsPanel /></Reveal>
        {overview && <RecentActivity activity={overview.activity} />}
      </div>
    </AccountLayout>
  );
}

function DashboardPlaceholder({ label }: { label: string }) {
  return <p role="status" className="mt-4 rounded-xl bg-surface-muted p-4 text-sm text-ink-muted">{label}…</p>;
}

async function DashboardTour({ identity, eligible, replay }: {
  identity: Promise<{ id: string } | null>; eligible: boolean; replay: boolean;
}) {
  const account = await identity;
  return account?.id ? <FirstRunTour key={account.id} accountId={account.id} eligible={eligible} replay={replay} /> : null;
}

async function Onboarding({ overview, identity, profile }: {
  overview: Summary | null; identity: Promise<{ id: string } | null>; profile: ReturnType<typeof dashboardRequest>;
}) {
  const [account, profileResponse] = await Promise.all([identity, profile]);
  if (!overview || !account || !profileResponse?.ok) return null;
  const career: { targetRoles: string[]; experience: string | null } = await profileResponse.json();
  return <OnboardingChecklist accountId={account.id} sampleEnabled={showSampleContent()}
    resumeUploaded={overview.counts.resumes > 0} profileComplete={career.targetRoles.length > 0 && career.experience !== null}
    savedAnalysis={overview.counts.savedAnalyses > 0} />;
}

async function DashboardHistory({ history, hasCursor }: { history: ReturnType<typeof historyRequest>; hasCursor: boolean }) {
  const response = await history;
  const savedPage = response?.ok ? await response.json() as { reports: ReportSummary[]; nextCursor: string | null } : null;
  const Chart = savedPage ? (await import("./score-history")).ScoreHistory : null;
  return <>
      {savedPage && Chart && <Chart reports={savedPage.reports} />}
      <Reveal aria-labelledby="saved-analyses-title" className="min-w-0 rounded-ui-panel border border-border p-4 sm:p-5">
        <h2 id="saved-analyses-title" className="text-xl font-semibold tracking-tight">Saved analyses</h2>
        {savedPage
          ? <SavedReports page={savedPage} hasCursor={hasCursor} />
          : <p role="alert" className="mt-3">
              Saved analyses could not be loaded. <Link className={linkClass} href="/dashboard">Reload recent reports</Link>
            </p>}
      </Reveal>
  </>;
}

function Overview({ summary }: { summary: Summary }) {
  const step = nextStep(summary.next);
  const metrics = [
    { title: "Uploaded resumes", count: summary.counts.resumes, href: "/resumes" },
    { title: "Saved comparisons", count: summary.counts.savedAnalyses, href: "#saved-analyses-title" },
    { title: "Live applications", count: summary.counts.liveApplications, href: "/applications" },
    ...(showSampleContent() ? [{ title: "Practice applications", count: summary.counts.practiceApplications, href: "/applications?source=practice" }] : []),
  ];

  return (
    <>
      <ReadinessCard metrics={metrics} />
      <section aria-labelledby="next-step" className="flex flex-wrap items-center justify-between gap-5 self-stretch rounded-ui-panel bg-brand p-5 text-on-brand sm:p-6">
        <div className="max-w-lg">
          <p className="mb-1 text-sm font-semibold text-on-brand">Your next step</p>
          <h2 id="next-step" className="text-2xl font-semibold tracking-tight">{step.heading}</h2>
          <p className="mt-2 text-sm leading-relaxed text-on-brand">{step.detail}</p>
        </div>
        <Link href={step.href} className={buttonStyles({ variant: "accent", className: "rounded-full" })}>
          {step.label} <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      </section>
    </>
  );
}

function RecentActivity({ activity }: { activity: Activity[] }) {
  return (
      <Reveal aria-labelledby="recent-activity" className="min-w-0 rounded-ui-panel border border-border p-4 sm:p-5">
        <h2 id="recent-activity" className="text-xl font-semibold tracking-tight">Recent activity</h2>
        {activity.length === 0 ? <EmptyState message="Your resume uploads and live job application updates will appear here." action={{ label: "Open resumes", href: "/resumes" }} /> :
          <ol className="ms-3 mt-4 space-y-4 border-s border-border-strong ps-5">
            {activity.map((item) => (
              <li key={item.id} className="relative flex flex-wrap items-start justify-between gap-x-4 gap-y-1 rounded-lg bg-surface-muted p-3">
                <span aria-hidden="true" className="absolute -start-8 top-3 grid size-6 place-items-center rounded-full border border-border-strong bg-surface text-link">
                  {item.kind === "resume" ? <FileText className="size-3.5" /> : <BriefcaseBusiness className="size-3.5" />}
                </span>
                <div className="min-w-0">
                  <Link className={`${linkClass} wrap-anywhere`}
                    href={item.kind === "resume" ? `/resumes?resumeId=${item.id}` : `/applications#application-${item.id}`}>{item.title}</Link>
                  <p className="text-sm text-ink-muted">{item.kind === "resume" ? "Resume uploaded" :
                    `${item.campusName ? `${item.campusName} · ` : ""}${stages[item.stage]}`}</p>
                </div>
                <time className="text-sm text-ink-muted" dateTime={item.date}>{reportDate.format(new Date(item.date))} UTC</time>
              </li>
            ))}
          </ol>}
      </Reveal>
  );
}

function SavedReports({ page, hasCursor }: {
  page: { reports: ReportSummary[]; nextCursor: string | null }; hasCursor: boolean;
}) {
  if (!page.reports.length && !hasCursor) return <EmptyState message="Save a comparison to see it here." action={{ label: "Compare a resume", href: "/compare" }} />;

  return (
    <>
      {page.reports.length ? (
        <ul className="mt-2 divide-y divide-border">
          {page.reports.map((report) => (
            <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <Link href={`/dashboard/${report.id}`} className={`${linkClass} wrap-anywhere`}>{report.jobTitle}</Link>
                <p className="mt-1 wrap-anywhere text-sm text-ink-muted">
                  {report.practice ? sources.sample : sources[report.jobSource]} · {report.resumeName}
                </p>
                <time className="text-sm text-ink-muted" dateTime={report.createdAt}>
                  {reportDate.format(new Date(report.createdAt))} UTC
                </time>
              </div>
              <p className="rounded-full bg-tint px-3 py-1 text-sm font-bold text-ink-strong">
                {report.score === null ? "Insufficient job requirements" : `${report.score}% match`}
              </p>
            </li>
          ))}
        </ul>
      ) : <EmptyState message="You’ve reached the end of your saved reports." action={{ label: "Newest reports", href: "/dashboard" }} />}
      {(hasCursor || page.nextCursor) && (
        <nav aria-label="Saved analysis pages" className="mt-5 flex gap-4">
          {hasCursor && page.reports.length > 0 && <Link className={linkClass} href="/dashboard">Newest reports</Link>}
          {page.nextCursor && <Link className={linkClass} href={`/dashboard?cursor=${encodeURIComponent(page.nextCursor)}`}>Older reports</Link>}
        </nav>
      )}
    </>
  );
}
