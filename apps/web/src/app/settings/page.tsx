import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { dashboardRequest } from "../dashboard/history-api";
import { SettingsForm, type AccountDetails } from "./settings-form";

export const metadata: Metadata = { title: "Account settings" };

export default async function SettingsPage() {
  const response = await dashboardRequest("/account");
  return <AccountLayout title="Account settings">
    {response?.ok ? <SettingsForm account={await response.json() as AccountDetails} />
      : <RetryPanel message="Account settings could not be loaded." />}
  </AccountLayout>;
}
