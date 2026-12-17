import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { comparisonOptions } from "../compare/comparison-options";
import { dashboardRequest } from "../dashboard/history-api";
import { Letters, type Letter } from "./letters";

export const metadata: Metadata = { title: "Cover letters" };

export default async function Page() {
  const [options, response] = await Promise.all([comparisonOptions(), dashboardRequest("/cover-letters")]);
  return <AccountLayout title="Cover letters" wide>
    {options && response?.ok ? <Letters options={options} initial={await response.json() as Letter[]} /> :
      <RetryPanel message="Cover letters could not be loaded." />}
  </AccountLayout>;
}
