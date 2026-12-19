import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { comparisonOptions } from "../compare/comparison-options";
import { Preparation } from "./preparation";

export const metadata: Metadata = { title: "Application preparation", robots: { index: false, follow: false } };

export default async function PreparationPage({ searchParams }: {
  searchParams: Promise<{ id?: string; resumeId?: string; jobId?: string; jobSource?: string }>;
}) {
  const [options, selection] = await Promise.all([comparisonOptions(), searchParams]);
  return <AccountLayout title="Application preparation" description="Review a match and approve the AI steps you want to run." wide>
    {options ? <Preparation options={options} selection={selection} /> : <RetryPanel message="Preparation options could not be loaded." />}
  </AccountLayout>;
}
