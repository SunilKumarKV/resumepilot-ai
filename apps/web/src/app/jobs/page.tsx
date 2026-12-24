import { redirectExpiredSession } from "../../lib/expired-session";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { RetryPanel } from "../../components/retry-panel";
import { AccountLayout } from "../../components/account-layout";
import { LiveJobCard } from "../placement/live-job-card";
import type { CampusJob } from "../placement/placement-api";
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
    fetch(`${origin}/live-jobs`, options).catch(() => null),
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
  const liveJobs: CampusJob[] | null = campus?.ok ? (await campus.json()).listings : null;
  const { jobId, sampleId } = await searchParams;
  const selected = saved.find(({ id }) => id === jobId) ?? samples.find(({ id }) => id === sampleId);
  const sample = Boolean(selected && selected.id === sampleId && selected.id !== jobId);
  const detail = selected ? await fetch(`${origin}/${sample ? "job-catalog" : "jobs"}/${selected.id}`, options).catch(() => null) : null;
  if (detail?.status === 401) await redirectExpiredSession();
  const externalJobs = external?.ok ? await external.json() as ExternalJob[] : null;
  const initialJob = detail?.ok ? await detail.json() as Job : undefined;
  return (
    <AccountLayout title="Jobs" wide>
      <section aria-labelledby="live-jobs" className="mb-5 space-y-3">
        <h2 id="live-jobs" className="text-xl font-semibold">Live Jobs</h2>
        {liveJobs === null ? <RetryPanel message="Live jobs could not be loaded." /> :
          liveJobs.length ? <ul className="grid gap-3 lg:grid-cols-2">
            {liveJobs.map((job) => <li key={job.id} className="min-w-0 rounded-xl border border-border p-4"><LiveJobCard job={job} /></li>)}
          </ul> : <p>No live jobs are available yet.</p>}
        <Link href="/placement#live-jobs" className="inline-block font-semibold text-link underline underline-offset-4">Browse live jobs</Link>
      </section>
      <Link href="/compare" className="mb-5 inline-block font-semibold text-link underline underline-offset-4">Compare a resume and job</Link>
      <SavedExternalJobs initial={externalJobs} />
      <SuggestCompany />
      <JobsWorkspace key={initialJob?.id} initialJobs={saved} samples={samples} initialJob={initialJob} initialSample={sample} />
    </AccountLayout>
  );
}
