import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { AccountLayout } from "../../components/account-layout";
import { ResumeLibrary } from "./resume-library";
import type { ResumeMetadata } from "./resume-library";

export default async function ResumesPage() {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const response = await fetch(`${apiOrigin()}/resumes`, {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store",
  }).catch(() => null);
  if (response?.status === 401) redirect("/login");
  if (!response?.ok) {
    return (
      <AccountLayout title="Resumes">
        <p role="alert">Your resumes could not be loaded. Refresh this page to try again.</p>
      </AccountLayout>
    );
  }

  const resumes: ResumeMetadata[] = await response.json();
  return (
    <AccountLayout title="Resumes">
      <Link href="/compare" className="mb-5 inline-block font-semibold text-teal-800 underline underline-offset-4">Compare a resume and job</Link>
      <ResumeLibrary initialResumes={resumes} />
    </AccountLayout>
  );
}
