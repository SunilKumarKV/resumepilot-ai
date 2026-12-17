import type { Metadata } from "next";
import Link from "next/link";
import { AccountLayout } from "../../components/account-layout";
import { EmptyState } from "../../components/ui/empty-state";
import { linkClass } from "../../components/form-feedback";
import { RetryPanel } from "../../components/retry-panel";
import { dashboardRequest } from "../dashboard/history-api";
import { Editor, type Draft } from "./editor";

export const metadata: Metadata = { title: "Resume editor" };

export default async function Page({ searchParams }: { searchParams: Promise<{ resumeId?: string }> }) {
  const { resumeId } = await searchParams;
  const response = await dashboardRequest(resumeId ? `/resume-editor/${encodeURIComponent(resumeId)}` : "/resumes");
  return <AccountLayout title="Resume editor" wide>
    {!response?.ok ? <RetryPanel message="The resume editor could not be loaded." /> : resumeId ?
      <Editor key={resumeId} id={resumeId} initial={await response.json() as Draft} /> :
      <Picker resumes={await response.json()} />}
  </AccountLayout>;
}

function Picker({ resumes }: { resumes: { id: string; fileName: string }[] }) {
  return resumes.length ? <ul className="space-y-3">{resumes.map(({ id, fileName }) =>
    <li key={id}><Link className={linkClass} href={`/resume-editor?resumeId=${id}`}>{fileName}</Link></li>)}</ul>
    : <EmptyState message="Upload a resume to start editing." action={{ href: "/resumes", label: "Open resumes" }} />;
}
