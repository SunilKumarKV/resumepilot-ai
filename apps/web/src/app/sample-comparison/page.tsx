import { Reveal } from "../../components/reveal";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { JsonLd } from "../../components/json-ld";
import { publicSite, showSampleContent, siteName } from "../../../site-config";
import { AccountLayout } from "../../components/account-layout";
import { MatchResultView, type MatchResult } from "../../components/match-result";
import { buttonStyles } from "../../components/ui/styles";
import { linkClass } from "../../components/form-feedback";
import example from "./sample-result.json";

const title = "Sample resume comparison";
const description = "See how ResumePilot compares a synthetic MCA resume with a practice job description.";
const { origin, indexable } = publicSite();
const url = origin ? `${origin}/sample-comparison` : undefined;

export const metadata: Metadata = {
  title, description,
  robots: { index: indexable, follow: indexable },
  alternates: indexable && url ? { canonical: url } : undefined,
  openGraph: { type: "website", title, description, siteName, url, images: ["/opengraph-image/dark"] },
  twitter: { card: "summary_large_image", title, description, images: ["/opengraph-image/light"] },
};

export default function SampleComparisonPage() {
  if (!showSampleContent()) notFound();
  return <AccountLayout title={title} publicPage>
    <JsonLd data={{
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: title,
      description,
      url,
      isPartOf: { "@type": "WebSite", name: siteName, url: origin },
    }} />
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
    <Reveal as="div" id="sample-match">
      <MatchResultView result={example as MatchResult} example />
    </Reveal>
    <Link href="/start" className={buttonStyles({ className: "mt-6" })}>Compare your own resume</Link>
  </AccountLayout>;
}
