import Link from "next/link";
import { linkClass } from "../../components/form-feedback";

export const jobActionClass = `${linkClass} inline-flex min-h-11 items-center`;

export function JobsNavigation({ recommendations = "/recommendations/live", liveJobs = "/jobs#live-jobs" }: {
  recommendations?: string; liveJobs?: string;
}) {
  return <nav aria-label="Jobs sections" className="mb-4 flex flex-wrap gap-x-5">
    <Link className={jobActionClass} href={liveJobs}>Live Jobs</Link>
    <Link className={jobActionClass} href="/jobs#saved-jobs">Private saved jobs</Link>
    <Link className={jobActionClass} href={recommendations}>Recommendations</Link>
  </nav>;
}
