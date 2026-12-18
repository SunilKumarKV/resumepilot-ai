import { redirectExpiredSession } from "../../lib/expired-session";
import Link from "next/link";
import { buttonClass } from "../../components/form-feedback";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { AccountLayout } from "../../components/account-layout";
import { VerifyEmailBanner } from "../../components/verify-email-banner";
import { ProfileForm } from "./profile-form";
import type { CareerProfile } from "./profile-form";

export const metadata: Metadata = { title: "Career profile" };

export default async function ProfilePage() {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const response = await fetch(`${apiOrigin()}/profile`, {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store",
  }).catch(() => null);
  if (response?.status === 401) await redirectExpiredSession();
  if (!response?.ok) {
    return (
      <AccountLayout title="Career profile">
        <p role="alert">Your profile could not be loaded. Refresh this page to try again.</p>
      </AccountLayout>
    );
  }

  const profile: CareerProfile = await response.json();
  const verification = await fetch(`${apiOrigin()}/account/verification`, {
    headers: { Cookie: `${session.name}=${session.value}` }, cache: "no-store",
  }).catch(() => null);
  const needsVerification = verification?.ok && (await verification.json()).verified === false;
  return (
    <AccountLayout title="Career profile">
      {needsVerification && <VerifyEmailBanner />}
      <div className="mb-4">
        <Link href="/career" className={buttonClass}>Open Career Assistant</Link>
      </div>
      <ProfileForm profile={profile} />
    </AccountLayout>
  );
}
