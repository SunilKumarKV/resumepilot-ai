import { redirectExpiredSession } from "../../lib/expired-session";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { RetryPanel } from "../../components/retry-panel";
import { AccountLayout } from "../../components/account-layout";
import { JobsWorkspace } from "./jobs-workspace";
import { SuggestCompany } from "./suggest-company";
import { SavedExternalJobs, type ExternalJob } from "./saved-external-jobs";
import type { Job, JobListing } from "./job-form";

export const metadata: Metadata = { title: "Jobs" };

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ jobId?: string; sampleId?: string }> }) {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const options = {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store" as const,
  };
  const origin = apiOrigin();
  const [jobs, catalog, campus, external] = await Promise.all([
    fetch(`${origin}/jobs`, options).catch(() => null),
    fetch(`${origin}/job-catalog`, options).catch(() => null),
    fetch(`${origin}/campus-jobs`, options).catch(() => null),
    fetch(`${origin}/saved-external-jobs`, options).catch(() => null),
  ]);

  if (jobs?.status === 401 || catalog?.status === 401 || campus?.status === 401) await redirectExpiredSession();
  if (!jobs?.ok || !catalog?.ok) {
    return (
      <AccountLayout title="Jobs" wide>
        <RetryPanel message="The jobs workspace could not be loaded." />
      </AccountLayout>
    );
  }

  const saved: JobListing[] = await jobs.json();
  const samples: JobListing[] = await catalog.json();
  const campusJobs: JobListing[] | null = campus?.ok ? await campus.json() : null;
  const { jobId, sampleId } = await searchParams;
  const selected = saved.find(({ id }) => id === jobId) ?? samples.find(({ id }) => id === sampleId);
  const sample = Boolean(selected && selected.id === sampleId && selected.id !== jobId);
  const detail = selected ? await fetch(`${origin}/${sample ? "job-catalog" : "jobs"}/${selected.id}`, options).catch(() => null) : null;
  if (detail?.status === 401) await redirectExpiredSession();
  const externalJobs = external?.ok ? await external.json() as ExternalJob[] : null;
  const initialJob = detail?.ok ? await detail.json() as Job : undefined;
  return (
    <AccountLayout title="Jobs" wide>
      <section aria-labelledby="campus-catalog" className="mb-5 rounded-xl border border-border bg-surface-muted p-4">
        <h2 id="campus-catalog" className="font-semibold">Published campus jobs</h2>
        <p className="mt-1 text-sm text-ink-muted">{campusJobs === null ? "The campus catalog could not be loaded." : campusJobs.length > 0
          ? "Your placement cell has published listings you can compare with your resume."
          : "No published campus listings are available to you. You can paste a job description below."}</p>
        <Link href="/placement#live-jobs" className="mt-2 inline-block font-semibold text-link underline underline-offset-4">Browse live jobs</Link>
      </section>
      <Link href="/compare" className="mb-5 inline-block font-semibold text-link underline underline-offset-4">Compare a resume and job</Link>
      <SavedExternalJobs initial={externalJobs} />
      <SuggestCompany />
      <JobsWorkspace key={initialJob?.id} initialJobs={saved} samples={samples} initialJob={initialJob} initialSample={sample} />
    </AccountLayout>
  );
}
