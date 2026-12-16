import type { Metadata } from "next";
import { AccountActionForm } from "../../components/account-action-form";
import { AccountLayout } from "../../components/account-layout";

export const metadata: Metadata = { title: "Verify email", referrer: "no-referrer" };

export default function Page() {
  return <AccountLayout title="Verify email" publicPage><AccountActionForm action="verify" /></AccountLayout>;
}
