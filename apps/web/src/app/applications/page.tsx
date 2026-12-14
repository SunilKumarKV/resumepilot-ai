import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import { RetryPanel } from "../../components/retry-panel";
import { AccountLayout } from "../../components/account-layout";
import { ApplicationTracker } from "./tracker";

export const metadata: Metadata = { title: "Applications" };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const { source } = await searchParams;
  const jar = await cookies();
  const session = jar.get("__Host-resumepilot_session") ?? jar.get("resumepilot_session");
  if (!session) redirect("/login");

  const [applications, resumes] = await Promise.all(["/applications", "/resumes"].map((path) =>
    fetch(`${apiOrigin()}${path}`, {
      headers: { Cookie: `${session.name}=${session.value}` }, cache: "no-store",
    }).catch(() => null),
  ));
  if (applications?.status === 401 || resumes?.status === 401) redirect("/login");
  return (
    <AccountLayout title="Applications" wide>
      {applications?.ok && resumes?.ok
        ? <ApplicationTracker initial={await applications.json()} resumes={await resumes.json()} initialSource={source === "practice" ? "practice" : "all"} />
        : <RetryPanel message="Applications could not be loaded." />}
    </AccountLayout>
  );
}
