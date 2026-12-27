import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { comparisonOptions } from "../compare/comparison-options";
import { CareerWorkspace } from "./workspace";
import { ThreadsPanel } from "./threads-panel";
import { LearningGaps } from "./learning-gaps";
import { ProgressionPanel } from "./progression-panel";

export const metadata: Metadata = { title: "Career Assistant" };

export default async function CareerPage() {
  const options = await comparisonOptions();
  return <AccountLayout title="Career Assistant" wide>
    {options ? <CareerWorkspace jobs={options.jobs} samples={options.samples} live={options.campusJobs} />
      : <RetryPanel message="The career workspace could not be loaded." />}
    {options && <LearningGaps resumes={options.resumes} />}
    <ThreadsPanel />
    {options && <ProgressionPanel jobs={options.jobs} samples={options.samples} campusJobs={options.campusJobs} />}
  </AccountLayout>;
}
