import { readError } from "../../components/form-feedback";
import { expireSession } from "../../lib/session-feedback";

export const statuses = { todo: "To Do", in_progress: "In Progress", complete: "Complete" } as const;
export const evidenceLabels = {
  role: "Career goal", required: "Required topic to review", preferred: "Preferred topic to review",
  experience: "Experience requirement to review", interview: "Interview topic to review", reviewed_skill: "Evidenced skill",
} as const;
export type Evidence = { kind: keyof typeof evidenceLabels; topic: string; source: string };
export type MilestoneDraft = { title: string; task: string; minutes: number; evidence: Evidence; resourceIds: string[] };
export type Milestone = MilestoneDraft & { id: string; status: keyof typeof statuses };
export type Goal = {
  id: string; role: string; targetDate: string | null; weeklyMinutes: number; archivedAt: string | null; version: number;
  job: { jobId: string; jobSource: string; title: string } | null; milestones: Milestone[];
};
export type Resource = { id: string; title: string; publisher: string; kind: string; url: string };
export type Data = {
  goals: Goal[]; roleDefaults: string[]; provider: "fake" | "gemini" | "disabled"; catalog: Resource[];
  resumes: Array<{ id: string; fileName: string }>;
  comparisons: Array<{ id: string; jobTitle: string; createdAt: string }>;
  interviews: Array<{ id: string; role: string; createdAt: string }>;
  salary: { status: "unavailable"; message: string };
};

export async function careerRequest<T>(path = "", method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/career${path}`, {
      method, signal, cache: "no-store",
      ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error("Connection lost. Check your connection and try again.");
  }
  if (response.status === 401) expireSession();
  if (!response.ok) throw new Error((await readError(response)).message);
  return response.json();
}
