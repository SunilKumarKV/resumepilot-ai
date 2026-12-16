import Link from "next/link";
import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { MatchResultView, type MatchResult } from "../../components/match-result";
import { buttonStyles } from "../../components/ui/styles";
import { linkClass } from "../../components/form-feedback";
import example from "./sample-result.json";

export const metadata: Metadata = {
  title: "Sample resume comparison",
  description: "See how ResumePilot compares a synthetic MCA resume with a practice job description.",
};

export default function SampleComparisonPage() {
  return <AccountLayout title="Sample resume comparison" publicPage>
    <p className="mb-4 rounded-lg border border-border bg-tint p-3 text-sm font-medium text-ink-strong">
      This is sample data. The resume and job are synthetic, and the example uses a precomputed match report.
    </p>
    <ol className="space-y-3">
      <li>
        <h2 className="font-semibold">Review the sample resume</h2>
        <p className="text-sm text-ink-muted">The candidate lists JavaScript and React and describes a campus timetable project.</p>
        <a className={linkClass} href="/sample-resume.pdf">Open the sample resume PDF</a>
      </li>
      <li>
        <h2 className="font-semibold">Review the Junior Developer role</h2>
        <p className="text-sm text-ink-muted">Required skills are JavaScript and Git. Preferred skills are React and SQL.</p>
      </li>
      <li>
        <a className={buttonStyles({ size: "sm" })} href="#sample-match">See the sample match</a>
      </li>
    </ol>
    <div id="sample-match">
      <MatchResultView result={example as MatchResult} example />
    </div>
    <Link href="/start" className={buttonStyles({ className: "mt-6" })}>Compare your own resume</Link>
  </AccountLayout>;
}
