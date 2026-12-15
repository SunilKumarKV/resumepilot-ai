import type { Metadata } from "next";
import Link from "next/link";
import { AccountLayout } from "../../../components/account-layout";
import { linkClass } from "../../../components/form-feedback";
import { RetryPanel } from "../../../components/retry-panel";
import { placementRequest } from "../../placement/placement-api";
import { comparisonOptions } from "../comparison-options";
import { ComparisonWorkspace } from "./workspace";

export const metadata: Metadata = { title: "Job comparison and tailoring" };

export default async function WorkspacePage({ searchParams }: {
  searchParams: Promise<{ resumeId?: string; jobId?: string; jobSource?: string; mode?: string }>;
}) {
  const [options, reviewed, initial] = await Promise.all([
    comparisonOptions(), placementRequest("/live-recommendations/options"), searchParams,
  ]);
  const eligible: { resumes: { id: string }[] } | null = reviewed?.ok ? await reviewed.json() : null;
  return <AccountLayout title="Job comparison and tailoring" wide>
    <Link className={linkClass} href="/compare">Back to Compare</Link>
    {options && eligible
      ? <ComparisonWorkspace {...options} resumes={options.resumes.filter(({ id }) => eligible.resumes.some((resume) => resume.id === id))} initial={initial} />
      : <RetryPanel message="Your available jobs and resumes could not be loaded." />}
  </AccountLayout>;
}
