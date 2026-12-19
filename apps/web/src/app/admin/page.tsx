import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { dashboardRequest } from "../dashboard/history-api";
import { AdminWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Platform operations",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const access = await dashboardRequest("/admin/access");
  return <AccountLayout title="Platform operations" description="Account administration and service metrics." wide>
    {access?.status === 403 ? <p>Platform administrator access is required.</p>
      : access?.ok ? <AdminWorkspace /> : <RetryPanel message="Platform access could not be checked." />}
  </AccountLayout>;
}
