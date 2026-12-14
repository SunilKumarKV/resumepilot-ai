import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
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
  { icon: "↑", title: "Upload your resume", detail: "Upload a text-based PDF. Review the extracted skills and projects, then correct anything the analysis missed." },
  { icon: "≍", title: "Compare it with a job", detail: "Paste a job description or use a listing from your placement cell. See which requirements your resume supports." },
  { icon: "✓", title: "Decide what to improve", detail: "Review the score breakdown and prioritized gaps. Save a comparison and download it when you need it." },
];

export default function Home() {
  return (
    <div className="bg-[#f7f8f2]">
      <header className="border-b border-[#dfe5d9]">
        <div className="mx-auto flex max-w-[82rem] items-center justify-between gap-4 px-5 py-4 sm:px-10">
          <Brand />
          <nav aria-label="Public navigation" className="flex items-center gap-6 text-sm font-semibold">
            <a href="#how-it-works" className="hidden hover:underline sm:inline">How it works</a>
            <Link href="/login" className="inline-flex min-h-10 items-center rounded-full border border-[#c9d4c9] px-4 hover:bg-[#e7eee4]">Sign in</Link>
          </nav>
        </div>
      </header>
      <main id="main-content">
        <section className="mx-auto grid max-w-[82rem] items-center gap-10 px-5 py-12 sm:px-10 sm:py-20 lg:grid-cols-[0.94fr_1.06fr] lg:gap-12">
          <div>
            <p className="mb-4 text-sm font-bold text-[#365c46]">For students and first-time applicants</p>
            <h1 className="max-w-[12ch] text-[clamp(3rem,6vw,5.5rem)] leading-[0.99] font-semibold tracking-[-0.065em]">
              Know what to improve before you apply.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-[#40594b] sm:text-xl">
              See how your resume matches a job description and which skills or experience you could show more clearly.
            </p>
            <Link href="/start" className="mt-7 inline-flex min-h-12 items-center gap-3 rounded-full bg-[#173b2e] px-6 py-3 font-semibold text-white hover:bg-[#245440]">
              Analyze your resume <span aria-hidden="true" className="text-[#e2f3a1]">↗</span>
            </Link>
          </div>
          <figure className="rounded-[1.75rem] bg-[#dfe9da] p-4 sm:p-7">
            <div className="overflow-hidden rounded-xl border border-[#c4d3c3] bg-[#f4f6f0] shadow-[0_12px_28px_#143c2826]">
              <Image src="/resumepilot-preview.webp" alt="ResumePilot dashboard with a synthetic resume and a saved comparison"
                width={1160} height={768} sizes="(min-width: 1050px) 550px, 90vw" priority className="h-auto w-full" />
            </div>
            <figcaption className="mt-3 text-center text-xs font-semibold text-[#355741]">Actual dashboard · Synthetic example</figcaption>
          </figure>
        </section>

        <section id="how-it-works" className="border-t border-[#dfe5d9] bg-white">
          <div className="mx-auto max-w-[82rem] px-5 py-12 sm:px-10 sm:py-16">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">How it works</h2>
            <ol className="mt-7 grid gap-4 md:grid-cols-3">
              {steps.map(({ icon, title, detail }) => (
                <li key={title} className="rounded-2xl border border-[#dfe5d9] bg-[#f7f8f2] p-6">
                  <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-[#e3eddb] text-lg font-semibold">{icon}</span>
                  <h3 className="mt-5 text-lg font-bold tracking-tight">{title}</h3>
                  <p className="mt-2 leading-relaxed text-[#40594b]">{detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="bg-[#173b2e] text-white">
          <div className="mx-auto grid max-w-[82rem] gap-4 px-5 py-12 sm:px-10 md:grid-cols-[0.8fr_1fr] md:gap-12">
            <h2 className="text-3xl font-semibold tracking-tight">Invited by your placement cell?</h2>
            <p className="max-w-xl leading-relaxed text-[#e0ebdd]">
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
