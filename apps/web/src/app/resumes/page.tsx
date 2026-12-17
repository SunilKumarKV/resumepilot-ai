import { buttonStyles } from "../../components/ui/styles";
import { redirectExpiredSession } from "../../lib/expired-session";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { RetryPanel } from "../../components/retry-panel";
import { AccountLayout } from "../../components/account-layout";
import { ResumeLibrary } from "./resume-library";
import type { ResumeDetail, ResumeMetadata } from "./resume-library";

export const metadata: Metadata = { title: "Resumes" };

export default async function ResumesPage({ searchParams }: { searchParams: Promise<{ resumeId?: string }> }) {
  const { resumeId } = await searchParams;
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const origin = apiOrigin();
  const options = {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store" as const,
  };
  const response = await fetch(`${origin}/resumes?includeArchived=true&includeDrafts=true`, options).catch(() => null);
  if (response?.status === 401) await redirectExpiredSession();
  if (!response?.ok) {
    return (
      <AccountLayout title="Resumes">
        <RetryPanel message="Your resumes could not be loaded." />
      </AccountLayout>
    );
  }

  const resumes: ResumeMetadata[] = await response.json();
  const selected = resumes.find(({ id }) => id === resumeId);
  const detail = selected ? await fetch(`${origin}/resumes/${selected.id}`, options).catch(() => null) : null;
  if (detail?.status === 401) await redirectExpiredSession();
  const preview: ResumeDetail | null = detail?.ok ? await detail.json() : null;
  return (
    <AccountLayout title="Resumes" action={<Link href="#resume-file" className={buttonStyles({ size: "sm" })}>Upload resume</Link>}>
      <Link href="/compare" className="mb-5 inline-block font-semibold text-link underline underline-offset-4">Compare a resume and job</Link>
      <Link href="/recommendations" className="mb-5 ml-4 inline-block font-semibold text-link underline underline-offset-4">Recommendations</Link>
      <div className="mb-5 flex flex-wrap gap-4 text-sm font-semibold text-link underline underline-offset-4">
        <Link href={preview ? `/resume-editor?resumeId=${preview.id}` : "/resume-editor"}>Open resume editor</Link>
        <Link href="/cover-letters">Cover letters</Link>
      </div>
      <ResumeLibrary key={preview?.id} initialResumes={resumes} initialPreview={preview} />
    </AccountLayout>
  );
}
