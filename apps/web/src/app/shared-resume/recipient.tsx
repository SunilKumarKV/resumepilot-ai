"use client";

import { useEffect, useRef, useState } from "react";
import { LoadingCrossfade, LoadingSnapshot } from "../../components/loading-crossfade";
import { LoadingShape } from "../../components/loading-shapes";
import { Button } from "../../components/ui/button";
import type { Content } from "../resume-editor/editor";
import { ResumePreview } from "../resume-editor/resume-preview";

type Share = { content: Content; expiresAt: string; download: boolean };

async function request(action: "view" | "download", token: string, format?: "pdf" | "docx", signal?: AbortSignal) {
  return fetch(`/api/shared-resume/${action}`, {
    method: "POST", credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(format ? { token, format } : { token }),
  });
}

export function Recipient() {
  const token = useRef("");
  const [view, setView] = useState<Share>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let controller: AbortController | undefined;
    function open() {
      controller?.abort();
      const hash = window.location.hash.slice(1);
      if (hash) {
        token.current = hash;
        window.history.replaceState(null, "", window.location.pathname);
      }
      controller = new AbortController();
      const { signal } = controller;
      setView(undefined);
      setError("");
      void (async () => {
        try {
          if (!/^[A-Za-z0-9_-]{43}$/u.test(token.current)) throw new Error();
          const response = await request("view", token.current, undefined, signal);
          if (!response.ok) throw new Error();
          const result: Share = await response.json();
          if (!signal.aborted) setView(result);
        } catch {
          if (!signal.aborted) setError("This resume link is unavailable. Open a current link from its owner.");
        }
      })();
    }
    open();
    window.addEventListener("hashchange", open);
    return () => { controller?.abort(); window.removeEventListener("hashchange", open); };
  }, []);

  async function download(format: "pdf" | "docx") {
    setPending(true);
    setError("");
    try {
      const response = await request("download", token.current, format);
      if (response.status === 404) {
        setView(undefined);
        throw new Error("This resume link is unavailable. Open a current link from its owner.");
      }
      if (!response.ok) throw new Error("The download could not be completed. Try again.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `shared-resume.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The download could not be completed.");
    } finally { setPending(false); }
  }

  if (!view && !error) return <>
    <p role="status" className="sr-only">Opening shared resume…</p>
    <LoadingSnapshot title="Shared resume"><LoadingShape title="Shared resume" /></LoadingSnapshot>
  </>;

  return <LoadingCrossfade title="Shared resume" className="space-y-4">
    {error && <p role="alert" className="text-danger">{error}</p>}
    {view ? <>
      <p className="text-sm text-ink-muted">Read-only · Expires <time dateTime={view.expiresAt}>{new Date(view.expiresAt).toLocaleString()}</time></p>
      <ResumePreview content={view.content} label="Shared resume preview" />
      {view.download && <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => void download("pdf")}>Download PDF</Button>
        <Button disabled={pending} variant="secondary" onClick={() => void download("docx")}>Download DOCX</Button>
      </div>}
    </> : null}
  </LoadingCrossfade>;
}
