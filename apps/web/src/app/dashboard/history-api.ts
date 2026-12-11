import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";

export async function historyRequest(path = "") {
  const cookieStore = await cookies();
  const session = cookieStore.get("__Host-resumepilot_session") ?? cookieStore.get("resumepilot_session");
  if (!session) redirect("/login");

  const response = await fetch(`${apiOrigin()}/saved-analyses${path}`, {
    headers: { Cookie: `${session.name}=${session.value}` },
    cache: "no-store",
  }).catch(() => null);
  if (response?.status === 401) redirect("/login");
  return response;
}

export type ReportSummary = {
  id: string;
  jobTitle: string;
  resumeName: string;
  score: number | null;
  createdAt: string;
};

export const reportDate = new Intl.DateTimeFormat("en", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});
