"use client";

import { useEffect, useRef, useState } from "react";
import { expireSession } from "../../lib/session-feedback";
import { readError } from "../../components/form-feedback";

type Job = { id: string; state: "queued" | "running" | "succeeded" | "failed"; message: string | null };
const active = (job: Job | null) => job?.state === "queued" || job?.state === "running";

export function useAnalysisJob(resumeId: string, onComplete: () => void) {
  const path = `/api/v1/resumes/${resumeId}/analysis/jobs`;
  const [job, setJob] = useState<Job | null>(null);
  const [known, setKnown] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const requestId = useRef<string | null>(null);
  const complete = useRef(onComplete);
  useEffect(() => { complete.current = onComplete; }, [onComplete]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll(id?: string) {
      try {
        const response = await fetch(id ? `/api/v1/analysis-jobs/${id}` : `${path}/latest`, {
          cache: "no-store", signal: controller.signal,
        });
        if (response.status === 401) { expireSession(); return; }
        if (id && response.status === 404) { setJob(null); setKnown(true); return; }
        if (!response.ok) throw new Error("Status unavailable");
        const current: Job | null = id ? await response.json() : (await response.json()).job;
        if (controller.signal.aborted) return;
        setKnown(true);
        setError("");
        setJob(current);
        if (current?.state === "succeeded") complete.current();
        if (current && active(current)) timer = setTimeout(() => void poll(current.id), 1200);
      } catch {
        if (!controller.signal.aborted) {
          setError("Analysis status could not be checked. Retrying shortly.");
          timer = setTimeout(() => void poll(id), 3000);
        }
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, reload]);

  async function enqueue(provider: "fake" | "gemini") {
    if (submitting || active(job)) return;
    requestId.current ??= crypto.randomUUID();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true, provider, requestId: requestId.current }) });
      if (response.status === 401) { expireSession(); return; }
      if (response.status === 409) {
        const { message } = await readError(response);
        requestId.current = null;
        setError(message);
        setReload((value) => value + 1);
        return;
      }
      if (!response.ok) { setError((await readError(response)).message); return; }
      const updated: Job = await response.json();
      setJob(updated);
      requestId.current = null;
      setReload((value) => value + 1);
    } catch {
      setError("Analysis could not be submitted. Retry to check the same request.");
    } finally { setSubmitting(false); }
  }

  return { job, known, submitting, active: active(job), error, enqueue };
}
