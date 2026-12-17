import { readError } from "../components/form-feedback";
import { expireSession } from "./session-feedback";

export async function candidateApi<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method, cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (response.status === 401) expireSession();
  if (!response.ok) throw new Error((await readError(response)).message);
  return response.status === 204 ? undefined as T : response.json();
}
