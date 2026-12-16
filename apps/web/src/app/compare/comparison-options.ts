import { redirectExpiredSession } from "../../lib/expired-session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import type { CampusJobOption, JobOption, ResumeOption } from "./comparison-form";

export async function comparisonOptions() {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const origin = apiOrigin();
  const options = { headers: { Cookie: `${session.name}=${session.value}` }, cache: "no-store" as const };
  const [resumes, jobs, samples, campusJobs] = await Promise.all(
    ["/resumes", "/jobs", "/job-catalog", "/campus-jobs"].map((path) => fetch(`${origin}${path}`, options).catch(() => null)),
  );
  if ([resumes, jobs, samples, campusJobs].some((response) => response?.status === 401)) await redirectExpiredSession();
  if (!resumes?.ok || !jobs?.ok || !samples?.ok || !campusJobs?.ok) return null;

  return {
    resumes: await resumes.json() as ResumeOption[],
    jobs: await jobs.json() as JobOption[],
    samples: await samples.json() as JobOption[],
    campusJobs: await campusJobs.json() as CampusJobOption[],
  };
}
