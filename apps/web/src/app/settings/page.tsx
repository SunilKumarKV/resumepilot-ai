import type { Metadata } from "next";
import { PageSectionTabs } from "../../components/page-section-tabs";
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
    <PageSectionTabs label="Settings sections" items={[
      { id: "settings-account", label: "Account" }, { id: "settings-notifications", label: "Notifications" },
      { id: "settings-billing", label: "Billing" }, { id: "settings-feedback", label: "Feedback" },
    ]} />
    <div id="settings-account" tabIndex={-1}>
      {response?.ok ? <SettingsForm account={await response.json() as AccountDetails} />
        : <RetryPanel message="Account settings could not be loaded." />}
    </div>
    <div id="settings-notifications" tabIndex={-1}>
      {preference ? <AlertPreference verified={preference.verified} initial={preference.emailEnabled} />
        : <RetryPanel message="Notification preferences could not be loaded." />}
    </div>
    <div id="settings-billing" tabIndex={-1}><BillingPanel pendingReturn={billing === "pending"} /></div>
    <div id="settings-feedback" tabIndex={-1}><FeedbackForm /></div>
  </AccountLayout>;
}
