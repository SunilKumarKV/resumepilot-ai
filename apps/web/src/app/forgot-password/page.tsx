import type { Metadata } from "next";
import { AccountActionForm } from "../../components/account-action-form";
import { AccountLayout } from "../../components/account-layout";

export const metadata: Metadata = { title: "Forgot password", referrer: "no-referrer" };

export default function Page() {
  return <AccountLayout title="Forgot password" publicPage><AccountActionForm action="request-reset" /></AccountLayout>;
}
