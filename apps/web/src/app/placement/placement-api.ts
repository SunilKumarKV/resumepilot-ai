import { redirectExpiredSession } from "../../lib/expired-session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import type { CampusFields, Job } from "../jobs/job-form";

export type Cell = { id: string; name: string };
export type Membership = { cell: Cell; role: "student" | "coordinator" };
export type CampusJob = Job & CampusFields & { cell: Cell | null; provider?: string | null; alternates?: { provider: string | null; applicationUrl: string | null }[]; status: "draft" | "published" | "closed" | "archived" };

export async function placementRequest(path: string) {
  const jar = await cookies();
  const session = jar.get("__Host-resumepilot_session") ?? jar.get("resumepilot_session");
  if (!session) redirect("/login");

  const response = await fetch(`${apiOrigin()}${path}`, {
    headers: { Cookie: `${session.name}=${session.value}` }, cache: "no-store",
  }).catch(() => null);
  if (response?.status === 401) await redirectExpiredSession();
  return response;
}
