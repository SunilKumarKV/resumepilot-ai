import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountLayout } from "../../../../components/account-layout";
import { jobActionClass } from "../../../jobs/jobs-navigation";
import { RetryPanel } from "../../../../components/retry-panel";
import { LiveJobCard } from "../../live-job-card";
import { placementRequest } from "../../placement-api";

export const metadata: Metadata = { title: "Live job" };

export default async function LiveJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const response = await placementRequest(`/live-jobs/${encodeURIComponent(id)}`);
  if (response?.status === 404) notFound();
  return <AccountLayout title="Live job">
    <Link className={jobActionClass} href="/jobs#live-jobs">Back to Live Jobs</Link>
    {response?.ok ? <article className="mt-4 rounded-xl border border-border-strong p-4"><LiveJobCard job={await response.json()} /></article>
      : <RetryPanel message="The listing could not be loaded." />}
  </AccountLayout>;
}
