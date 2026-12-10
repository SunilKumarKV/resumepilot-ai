import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { AccountLayout } from "../../components/account-layout";
import { ComparisonForm } from "./comparison-form";
import type { JobOption, ResumeOption } from "./comparison-form";

export default async function ComparePage() {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const origin = apiOrigin();
  const options = { headers: { Cookie: `${session.name}=${session.value}` }, cache: "no-store" as const };
  const [resumes, jobs, samples] = await Promise.all(
    ["/resumes", "/jobs", "/job-catalog"].map((path) => fetch(`${origin}${path}`, options).catch(() => null)),
  );
  if ([resumes, jobs, samples].some((response) => response?.status === 401)) redirect("/login");
  if (!resumes?.ok || !jobs?.ok || !samples?.ok) {
    return (
      <AccountLayout title="Compare" wide>
        <p role="alert">The comparisons workspace could not be loaded. Refresh the page to try again.</p>
      </AccountLayout>
    );
  }

  const resumeOptions: ResumeOption[] = await resumes.json();
  const privateJobs: JobOption[] = await jobs.json();
  const sampleJobs: JobOption[] = await samples.json();
  return (
    <AccountLayout title="Compare" wide>
      <ComparisonForm resumes={resumeOptions} jobs={privateJobs} samples={sampleJobs} />
    </AccountLayout>
  );
}
