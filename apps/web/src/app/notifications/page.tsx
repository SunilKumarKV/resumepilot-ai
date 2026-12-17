import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { dashboardRequest } from "../dashboard/history-api";
import { Inbox, type InboxData } from "./inbox";

export const metadata: Metadata = { title: "Notifications" };

export default async function Page() {
  const response = await dashboardRequest("/notifications");
  return <AccountLayout title="Notifications">
    {response?.ok ? <Inbox initial={await response.json() as InboxData} /> : <RetryPanel message="Notifications could not be loaded." />}
  </AccountLayout>;
}
