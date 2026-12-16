import { returnPath } from "../../lib/session-feedback";
import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { CredentialsForm } from "../../components/credentials-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ registered?: string; next?: string; returnTo?: string; expired?: string }> }) {
  const { registered, next, returnTo, expired } = await searchParams;
  return (
    <AccountLayout title="Sign in" publicPage>
      {registered === "1" && <p role="status" className="mb-5 text-sm font-medium text-link">Sign in with your email and password. If you already had an account, use your existing password.</p>}
      {expired === "1" && <p role="status" className="mb-5 text-sm font-medium text-warning">Session expired, sign in again.</p>}
      <CredentialsForm mode="login" startResume={next === "resumes"} returnTo={returnPath(returnTo)} />
    </AccountLayout>
  );
}
