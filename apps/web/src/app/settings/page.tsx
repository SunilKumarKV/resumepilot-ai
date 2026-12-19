import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { dashboardRequest } from "../dashboard/history-api";
import { AlertPreference } from "./alert-preference";
import { SettingsForm, type AccountDetails } from "./settings-form";

import { BillingPanel } from "./billing-panel";
import { FeedbackForm } from "./feedback-form";

export const metadata: Metadata = { title: "Account settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ billing?: string }> }) {
  const { billing } = await searchParams;
  const [response, notifications] = await Promise.all([dashboardRequest("/account"), dashboardRequest("/notifications")]);
  const preference = notifications?.ok ? await notifications.json() as { verified: boolean; emailEnabled: boolean } : null;
  return <AccountLayout title="Account settings">
    {response?.ok ? <SettingsForm account={await response.json() as AccountDetails} />
      : <RetryPanel message="Account settings could not be loaded." />}
    {preference ? <AlertPreference verified={preference.verified} initial={preference.emailEnabled} />
      : <RetryPanel message="Notification preferences could not be loaded." />}
    <BillingPanel pendingReturn={billing === "pending"} />
    <FeedbackForm />
  </AccountLayout>;
}
