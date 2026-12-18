import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { comparisonOptions } from "../compare/comparison-options";
import { PracticeForm } from "./practice-form";

export const metadata: Metadata = { title: "Interview Practice" };

export default async function InterviewPracticePage({ searchParams }: {
  searchParams: Promise<{ resumeId?: string; jobId?: string; jobSource?: string; mock?: string }>;
}) {
  const [selection, options] = await Promise.all([searchParams, comparisonOptions()]);
  const resumeId = options?.resumes.find(({ id }) => id === selection.resumeId)?.id ?? "";
  const jobs = selection.jobSource === "private" ? options?.jobs :
    selection.jobSource === "sample" ? options?.samples :
      selection.jobSource === "campus" ? options?.campusJobs : undefined;
  const jobId = jobs?.find(({ id }) => id === selection.jobId)?.id;
  const jobChoice = jobId ? `${selection.jobSource}:${jobId}` : "";

  return (
    <AccountLayout title="Interview Practice" wide>
      {options ? <PracticeForm key={`${resumeId}/${jobChoice}`} {...options}
        initialResumeId={resumeId} initialJobChoice={jobChoice} initialMock={typeof selection.mock === "string" && /^[a-f0-9-]{36}$/i.test(selection.mock) ? selection.mock : ""} /> :
        <p role="alert">The practice workspace could not be loaded. Refresh the page to try again.</p>}
    </AccountLayout>
  );
}
