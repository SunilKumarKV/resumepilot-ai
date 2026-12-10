import { AccountLayout } from "../../components/account-layout";
import { CredentialsForm } from "../../components/credentials-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ registered?: string }> }) {
  const { registered } = await searchParams;
  return (
    <AccountLayout title="Sign in">
      {registered === "1" && <p role="status" className="mb-5 text-sm font-medium text-teal-800">Account created. Sign in to set up your career profile.</p>}
      <CredentialsForm mode="login" />
    </AccountLayout>
  );
}
