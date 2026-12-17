import type { Metadata } from "next";
import { AccountLayout } from "../../components/account-layout";
import { RetryPanel } from "../../components/retry-panel";
import { dashboardRequest } from "../dashboard/history-api";
import { ResumePicker } from "./resume-picker";
import { Editor, type Draft } from "./editor";

export const metadata: Metadata = { title: "Resume editor" };

export default async function Page({ searchParams }: { searchParams: Promise<{ resumeId?: string }> }) {
  const { resumeId } = await searchParams;
  const response = await dashboardRequest(resumeId ? `/resume-editor/${encodeURIComponent(resumeId)}` : "/resume-editor");
  return <AccountLayout title="Resume editor" wide>
    {!response?.ok ? <RetryPanel message="The resume editor could not be loaded." /> : resumeId ?
      <Editor key={resumeId} id={resumeId} initial={await response.json() as Draft} /> :
      <ResumePicker resumes={await response.json()} />}
  </AccountLayout>;
}
