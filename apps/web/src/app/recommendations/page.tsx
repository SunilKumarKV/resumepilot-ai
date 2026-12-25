import { redirectExpiredSession } from "../../lib/expired-session";
import Link from "next/link";
import { linkClass } from "../../components/form-feedback";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { AccountLayout } from "../../components/account-layout";
import type { ResumeOption } from "../compare/comparison-form";
import { Recommendations } from "./recommendations";

export const metadata: Metadata = { title: "Recommendations" };

export default async function RecommendationsPage({ searchParams }: { searchParams: Promise<{ practice?: string }> }) {
  if ((await searchParams).practice !== "true") redirect("/recommendations/live");
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const options = {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store" as const,
  };
  const catalog = await fetch(`${apiOrigin()}/job-catalog`, options).catch(() => null);
  if (catalog?.status === 401) await redirectExpiredSession();
  if (catalog?.ok && !(await catalog.json()).length) redirect("/recommendations/live");
  const response = await fetch(`${apiOrigin()}/resumes`, {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store",
  }).catch(() => null);
  if (response?.status === 401) await redirectExpiredSession();
  if (!response?.ok) {
    return (
      <AccountLayout title="Recommendations" wide>
        <p role="alert">Your resumes could not be loaded. Refresh the page to try again.</p>
      </AccountLayout>
    );
  }

  const resumes: ResumeOption[] = await response.json();
  return (
    <AccountLayout title="Recommendations" wide>
      <Link className={`${linkClass} mb-4 inline-block`} href="/recommendations/live">Live recommendations</Link>
      <Recommendations resumes={resumes} />
    </AccountLayout>
  );
}
