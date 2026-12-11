import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { AccountLayout } from "../../components/account-layout";
import { ProfileForm } from "./profile-form";
import type { CareerProfile } from "./profile-form";

export default async function ProfilePage() {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const response = await fetch(`${apiOrigin()}/profile`, {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store",
  }).catch(() => null);
  if (response?.status === 401) redirect("/login");
  if (!response?.ok) {
    return (
      <AccountLayout title="Career profile">
        <p role="alert">Your profile could not be loaded. Refresh this page to try again.</p>
      </AccountLayout>
    );
  }

  const profile: CareerProfile = await response.json();
  return (
    <AccountLayout title="Career profile">
      <Link href="/resumes" className="mb-6 inline-block font-semibold text-teal-800 underline underline-offset-4">Resumes</Link>
      <Link href="/applications" className="mb-6 ml-4 inline-block font-semibold text-teal-800 underline underline-offset-4">Applications</Link>
      <Link href="/placement" className="mb-6 ml-4 inline-block font-semibold text-teal-800 underline underline-offset-4">Placement Cell</Link>
      <Link href="/jobs" className="mb-6 ml-4 inline-block font-semibold text-teal-800 underline underline-offset-4">Jobs</Link>
      <Link href="/interview-practice" className="mb-6 ml-4 inline-block font-semibold text-teal-800 underline underline-offset-4">Interview Practice</Link>
      <Link href="/compare" className="mb-6 ml-4 inline-block font-semibold text-teal-800 underline underline-offset-4">Compare</Link>
      <Link href="/dashboard" className="mb-6 ml-4 inline-block font-semibold text-teal-800 underline underline-offset-4">Dashboard</Link>
      <Link href="/recommendations" className="mb-6 ml-4 inline-block font-semibold text-teal-800 underline underline-offset-4">Recommendations</Link>
      <ProfileForm profile={profile} />
    </AccountLayout>
  );
}
