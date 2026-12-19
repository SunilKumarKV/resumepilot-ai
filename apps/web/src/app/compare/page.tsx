import { buttonStyles } from "../../components/ui/styles";
import type { Metadata } from "next";
import Link from "next/link";
import { RetryPanel } from "../../components/retry-panel";
import { AccountLayout } from "../../components/account-layout";
import { ComparisonForm } from "./comparison-form";
import { comparisonOptions } from "./comparison-options";
import { linkClass } from "../../components/form-feedback";

export const metadata: Metadata = { title: "Compare" };

export default async function ComparePage({ searchParams }: {
  searchParams: Promise<{ resumeId?: string; jobId?: string; jobSource?: string }>;
}) {
  const selection = await searchParams;
  const options = await comparisonOptions();
  if (!options) {
    return (
      <AccountLayout title="Compare" wide>
        <RetryPanel message="The comparisons workspace could not be loaded." />
      </AccountLayout>
    );
  }

  const { resumes: resumeOptions, jobs: privateJobs, samples: sampleJobs, campusJobs } = options;
  const selectedResume = resumeOptions.find(({ id }) => id === selection.resumeId)?.id ?? "";
  const selectedJob = selection.jobSource === "sample" ? sampleJobs.find(({ id }) => id === selection.jobId)
    : selection.jobSource === "private" ? privateJobs.find(({ id }) => id === selection.jobId)
      : selection.jobSource === "campus" ? campusJobs.find(({ id }) => id === selection.jobId) : undefined;
  const jobChoice = selectedJob ? `${selection.jobSource}:${selectedJob.id}` : "";
  return (
    <AccountLayout title="Compare" wide action={<Link href="/compare/versions" className={buttonStyles({ size: "sm" })}>Compare Versions</Link>}>
      <Link href={`/compare/workspace?${new URLSearchParams({
        mode: jobChoice ? "versions" : "jobs", resumeId: selectedResume,
        jobId: selectedJob?.id ?? "", jobSource: jobChoice.split(":")[0],
      })}`} className={`${linkClass} mb-5 ml-4 inline-block`}>Compare jobs and tailor resumes</Link>
      <Link href={`/preparation?${new URLSearchParams({
        resumeId: selectedResume, jobId: selectedJob?.id ?? "", jobSource: jobChoice.split(":")[0],
      })}`} className={`${linkClass} mb-5 ml-4 inline-block`}>Prepare an application</Link>
      <ComparisonForm key={`${selectedResume}/${jobChoice}`} resumes={resumeOptions} jobs={privateJobs}
        samples={sampleJobs} campusJobs={campusJobs} initialResumeId={selectedResume} initialJobChoice={jobChoice} />
    </AccountLayout>
  );
}
