import { PublicFooter } from "../components/public-information";
import { Reveal } from "../components/reveal";
import { SkipLink } from "../components/skip-link";
import { ArrowUpRight, BriefcaseBusiness, Check, Columns2, FileCheck, ListChecks, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "../components/theme-toggle";
import { buttonStyles } from "../components/ui/styles";
import { Brand } from "../components/brand";
import { JsonLd } from "../components/json-ld";
import { LandingPreview } from "./landing-preview";
import { publicSite, showSampleContent, siteDescription, siteName } from "../../site-config";

const { indexable, origin } = publicSite();
const title = "Know what to improve before you apply";

export const metadata: Metadata = {
  title: { absolute: `${siteName} | Resume analysis and job matching` },
  description: siteDescription,
  robots: { index: indexable, follow: indexable },
  alternates: indexable && origin ? { canonical: `${origin}/` } : undefined,
  openGraph: {
    type: "website", siteName, title: `${title} | ${siteName}`, description: siteDescription,
    url: indexable && origin ? `${origin}/` : undefined, images: ["/opengraph-image/dark"],
  },
  twitter: {
    card: "summary_large_image", title: `${title} | ${siteName}`, description: siteDescription,
    images: ["/opengraph-image/light"],
  },
};

const features = [
  { icon: Columns2, title: "Explainable match scores", detail: "See which job requirements your resume supports and which ones lack evidence." },
  { icon: FileCheck, title: "PDF readability", detail: "Check the text the PDF parser detected and review its findings on sections, contact details, and dates." },
  { icon: ListChecks, title: "Resume tailoring", detail: "Review suggested wording against the original facts and choose which edits to keep." },
  { icon: BriefcaseBusiness, title: "Application tracking", detail: "Organize saved jobs by stage and keep track of the resume version you used." },
];

const steps = [
  { icon: Upload, title: "Upload a text-based PDF", detail: "Review the extracted text and correct the structured profile if needed." },
  { icon: Columns2, title: "Choose a job to compare", detail: showSampleContent()
    ? "Paste a job description, try a practice example, or choose an available campus listing."
    : "Paste a job description or choose an available listing." },
  { icon: Check, title: "Decide what to improve", detail: "Review prioritized gaps and save the comparison to revisit later." },
];

const questions = [
  ...(showSampleContent() ? [{ question: "Can I try it without uploading my resume?", answer: "Open the sample comparison to see a precomputed match report without creating an account." }] : []),
  { question: "What does the match score mean?", answer: "It summarizes the evidence in a reviewed resume against one job’s requirements. The breakdown shows what contributed to the score." },
  { question: "What kind of PDF should I upload?", answer: "Use a text-based PDF. If yours contains scanned images, export a text-based PDF from the original document." },
  { question: "How do placement cells work?", answer: "Join using your coordinator’s invitation to see published campus jobs. You choose whether to share a saved comparison summary and can revoke access later." },
];

export default function Home() {
  return (
    <div className="bg-canvas">
      <SkipLink />
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: siteName,
        description: siteDescription,
        url: origin ? `${origin}/` : undefined,
        applicationCategory: "EducationalApplication",
        operatingSystem: "Any",
      }} />
      <header className="sticky top-0 z-30 border-b glass-surface">
        <div className="mx-auto flex max-w-[82rem] flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-10">
          <Brand />
          <nav aria-label="Public navigation" className="flex flex-wrap items-center gap-2 text-sm font-semibold sm:gap-4">
            <a href="#how-it-works" className="hidden hover:underline md:inline">How it works</a>
            <a href="#faq" className="hidden hover:underline md:inline">FAQ</a>
            <Link href="/login" prefetch={false} className={buttonStyles({ variant: "secondary", size: "sm", className: "min-h-10" })}>Sign in</Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        <div className="landing-hero">
          <section className="mx-auto grid max-w-[82rem] items-center gap-10 px-5 py-12 sm:px-10 sm:py-20 lg:grid-cols-[0.94fr_1.06fr] lg:gap-12">
            <div>
              <p className="mb-4 text-sm font-bold text-ink-muted">For students and first-time applicants</p>
              <h1 className="max-w-[12ch] text-[clamp(3rem,6vw,5.5rem)] leading-[0.99] font-semibold tracking-[-0.065em]">
                Know what to improve before you apply.
              </h1>
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-ink-muted">
                See how your resume matches a job description and which skills or experience you could show more clearly.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link href="/start" prefetch={false} className={buttonStyles({ size: "lg", className: "rounded-full" })}>
                  Analyze your resume <ArrowUpRight aria-hidden="true" className="size-5" />
                </Link>
                {showSampleContent() && <Link href="/sample-comparison" prefetch={false} className={buttonStyles({ variant: "secondary", size: "lg", className: "rounded-full" })}>Try a sample</Link>}
              </div>
            </div>
            {showSampleContent() && <LandingPreview />}
          </section>
        </div>

        <Reveal id="features" className="scroll-mt-28 border-t border-border bg-surface">
          <div className="mx-auto max-w-[82rem] px-4 py-12 sm:px-10 sm:py-16">
            <h2 className="text-3xl font-semibold tracking-tight">Review each application before you send it</h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {features.map(({ icon: Icon, title, detail }) => (
                <li key={title} className="rounded-2xl border border-border bg-surface-muted p-5">
                  <Icon aria-hidden="true" className="size-6 text-link" />
                  <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-muted">{detail}</p>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>

        <Reveal id="how-it-works" className="mx-auto max-w-[82rem] scroll-mt-28 px-4 py-12 sm:px-10 sm:py-16">
          <h2 className="text-3xl font-semibold tracking-tight">How it works</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {steps.map(({ icon: Icon, title, detail }) => (
              <li key={title} className="rounded-2xl border border-border bg-surface p-5">
                <Icon aria-hidden="true" className="size-5 text-link" />
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 leading-relaxed text-ink-muted">{detail}</p>
              </li>
            ))}
          </ol>
        </Reveal>

        <Reveal id="faq" className="scroll-mt-28 border-y border-border bg-surface">
          <div className="mx-auto max-w-4xl px-4 py-12 sm:px-10 sm:py-16">
            <h2 className="text-3xl font-semibold tracking-tight">Frequently asked questions</h2>
            <div className="mt-6 divide-y divide-border rounded-xl border border-border">
              {questions.map(({ question, answer }) => <details key={question} className="px-4 py-3">
                <summary className="cursor-pointer font-semibold">{question}</summary>
                <p className="mt-3 max-w-prose leading-relaxed text-ink-muted">{answer}</p>
              </details>)}
            </div>
          </div>
        </Reveal>

        <Reveal className="bg-brand text-on-brand">
          <div className="mx-auto flex max-w-[82rem] flex-wrap items-center justify-between gap-5 px-4 py-12 sm:px-10">
            <h2 className="max-w-xl text-3xl font-semibold tracking-tight">Bring your resume and a job you’re considering.</h2>
            <Link href="/start" prefetch={false} className={buttonStyles({ variant: "accent", size: "lg", className: "rounded-full" })}>Get started</Link>
          </div>
        </Reveal>
      </main>
      <PublicFooter />
    </div>
  );
}
