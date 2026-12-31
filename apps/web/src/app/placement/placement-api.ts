import { redirectExpiredSession } from "../../lib/expired-session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiOrigin } from "../../../api-origin";
import type { CampusFields, Job } from "../jobs/job-form";

export type Cell = { id: string; name: string };
export type Membership = { cell: Cell; role: "student" | "coordinator" };
import type { JobAlternate, JobOrigin, ListingFreshness } from "./live-job-source";

export type CampusJob = Job & CampusFields & JobOrigin & { cell: Cell | null; sourceKind?: "practice" | "campus" | "provider"; lastCheckedAt?: string | null; freshness?: ListingFreshness; alternates?: JobAlternate[]; status: "draft" | "published" | "closed" | "archived" };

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
