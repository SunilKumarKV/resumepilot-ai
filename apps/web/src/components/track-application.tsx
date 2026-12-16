"use client";

import { toast } from "sonner";

import Link from "next/link";
import { expireSession } from "../lib/session-feedback";
import { useRef, useState } from "react";
import { buttonClass, linkClass, readError } from "./form-feedback";

export function TrackApplication({ jobId, jobSource }: { jobId: string; jobSource: "private" | "sample" | "campus" }) {
  const requestId = useRef<string | null>(null);
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [id, setId] = useState("");
  const [error, setError] = useState("");

  async function track() {
    if (inFlight.current || id) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      requestId.current ??= crypto.randomUUID();
      const response = await fetch("/api/applications", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, jobSource, requestId: requestId.current }),
      });
      if (response.status === 401) expireSession();
      else if (!response.ok) setError((await readError(response)).message);
      else {
        setId((await response.json()).id);
        toast.success("Job added to Applications.");
      }
    } catch {
      setError("The application could not be tracked. Try again.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <div className="mt-4">
      {id ? <p role="status">Application added. <Link className={linkClass} href={`/applications#application-${id}`}>Open Applications</Link></p> :
        <button type="button" className={buttonClass} onClick={() => void track()} disabled={pending}>
          {pending ? "Adding application…" : jobSource === "campus" ? "Track Job" : "Track application"}
        </button>}
      {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}
