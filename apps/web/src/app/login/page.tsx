import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { CredentialsForm } from "../../components/credentials-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ registered?: string; next?: string }> }) {
  const { registered, next } = await searchParams;
  return (
    <AccountLayout title="Sign in" publicPage>
      {registered === "1" && <p role="status" className="mb-5 text-sm font-medium text-teal-800">Account created. Sign in to set up your career profile.</p>}
      <CredentialsForm mode="login" startResume={next === "resumes"} />
    </AccountLayout>
  );
}
