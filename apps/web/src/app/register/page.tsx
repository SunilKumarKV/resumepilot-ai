import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { CredentialsForm } from "../../components/credentials-form";

export const metadata: Metadata = { title: "Create your account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <AccountLayout title="Create your account" publicPage>
      <CredentialsForm mode="register" startResume={next === "resumes"} />
    </AccountLayout>
  );
}
