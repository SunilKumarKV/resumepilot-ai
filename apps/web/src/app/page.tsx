import { SkipLink } from "../components/skip-link";
import { ArrowUpRight, Check, Columns2, Upload } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ThemeToggle } from "../components/theme-toggle";
import { buttonStyles } from "../components/ui/styles";
import { Brand } from "../components/brand";
import { publicSite, siteDescription, siteName } from "../../site-config";

const { indexable, origin } = publicSite();
const title = "Know what to improve before you apply";

export const metadata: Metadata = {
  title: `${siteName} | Resume analysis and job matching`,
  description: siteDescription,
  robots: { index: indexable, follow: indexable },
  alternates: indexable && origin ? { canonical: `${origin}/` } : undefined,
  openGraph: {
    type: "website", siteName, title: `${title} | ${siteName}`, description: siteDescription,
    url: indexable && origin ? `${origin}/` : undefined,
  },
  twitter: {
    card: "summary_large_image", title: `${title} | ${siteName}`, description: siteDescription,
    images: origin ? [`${origin}/opengraph-image`] : ["/opengraph-image"],
  },
};

const steps = [
  { icon: Upload, title: "Upload your resume", detail: "Upload a text-based PDF. Review the extracted skills and projects, then correct anything the analysis missed." },
  { icon: Columns2, title: "Compare it with a job", detail: "Paste a job description or use a listing from your placement cell. See which requirements your resume supports." },
  { icon: Check, title: "Decide what to improve", detail: "Review the score breakdown and prioritized gaps. Save a comparison and download it when you need it." },
];

export default function Home() {
  return (
    <div className="bg-canvas">
      <SkipLink />
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-[82rem] flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-10">
          <Brand />
          <nav aria-label="Public navigation" className="flex flex-wrap items-center gap-2 text-sm sm:gap-4 font-semibold">
            <a href="#how-it-works" className="hidden hover:underline sm:inline">How it works</a>
            <Link href="/login" className={buttonStyles({ variant: "secondary", size: "sm", className: "min-h-10" })}>Sign in</Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className="mx-auto grid max-w-[82rem] items-center gap-10 px-5 py-12 sm:px-10 sm:py-20 lg:grid-cols-[0.94fr_1.06fr] lg:gap-12">
          <div>
            <p className="mb-4 text-sm font-bold text-ink-muted">For students and first-time applicants</p>
            <h1 className="max-w-[12ch] text-[clamp(3rem,6vw,5.5rem)] leading-[0.99] font-semibold tracking-[-0.065em]">
              Know what to improve before you apply.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ink-muted sm:text-xl">
              See how your resume matches a job description and which skills or experience you could show more clearly.
            </p>
            <Link href="/start" className={buttonStyles({ size: "lg", className: "mt-7 rounded-full" })}>
              Analyze your resume <ArrowUpRight aria-hidden="true" className="size-5" />
            </Link>
          </div>
          <figure className="rounded-[1.75rem] bg-tint p-4 sm:p-7">
            <div className="overflow-hidden rounded-xl border border-border-strong bg-canvas shadow-lg">
              <Image src="/resumepilot-preview.webp" alt="ResumePilot dashboard with a synthetic resume and a saved comparison"
                width={1160} height={768} sizes="(min-width: 1050px) 550px, 90vw" priority className="h-auto w-full" />
            </div>
            <figcaption className="mt-3 text-center text-xs font-semibold text-ink-muted">Actual dashboard · Synthetic example</figcaption>
          </figure>
        </section>

        <section id="how-it-works" className="border-t border-border bg-surface">
          <div className="mx-auto max-w-[82rem] px-5 py-12 sm:px-10 sm:py-16">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">How it works</h2>
            <ol className="mt-7 grid gap-4 md:grid-cols-3">
              {steps.map(({ icon: Icon, title, detail }) => (
                <li key={title} className="rounded-2xl border border-border bg-canvas p-6">
                  <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-tint"><Icon className="size-5" /></span>
                  <h3 className="mt-5 text-lg font-bold tracking-tight">{title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-muted">{detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="bg-brand text-on-brand">
          <div className="mx-auto grid max-w-[82rem] gap-4 px-5 py-12 sm:px-10 md:grid-cols-[0.8fr_1fr] md:gap-12">
            <h2 className="text-3xl font-semibold tracking-tight">Invited by your placement cell?</h2>
            <p className="max-w-xl leading-relaxed text-on-brand">
              Join with your coordinator’s invitation to see published campus jobs. You choose which saved comparison summaries to share with your cell and can revoke access from the report.
            </p>
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-[82rem] items-center justify-between gap-4 px-5 py-6 sm:px-10">
        <Brand />
      </footer>
    </div>
  );
}
