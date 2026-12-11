import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { AccountLayout } from "../../components/account-layout";
import { JobsWorkspace } from "./jobs-workspace";
import type { JobListing } from "./job-form";

export default async function JobsPage() {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const options = {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store" as const,
  };
  const origin = apiOrigin();
  const [jobs, catalog] = await Promise.all([
    fetch(`${origin}/jobs`, options).catch(() => null),
    fetch(`${origin}/job-catalog`, options).catch(() => null),
  ]);

  if (jobs?.status === 401 || catalog?.status === 401) redirect("/login");
  if (!jobs?.ok || !catalog?.ok) {
    return (
      <AccountLayout title="Jobs" wide>
        <p role="alert">The jobs workspace could not be loaded. Refresh this page to try again.</p>
      </AccountLayout>
    );
  }

  const saved: JobListing[] = await jobs.json();
  const samples: JobListing[] = await catalog.json();
  return (
    <AccountLayout title="Jobs" wide>
      <Link href="/placement" className="mb-5 mr-4 inline-block font-semibold text-teal-800 underline underline-offset-4">Campus jobs</Link>
      <Link href="/compare" className="mb-5 inline-block font-semibold text-teal-800 underline underline-offset-4">Compare a resume and job</Link>
      <JobsWorkspace initialJobs={saved} samples={samples} />
    </AccountLayout>
  );
}
