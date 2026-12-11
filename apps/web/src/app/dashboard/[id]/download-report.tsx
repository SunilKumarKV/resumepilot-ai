"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass } from "../../../components/form-feedback";

export function DownloadReport({ id }: { id: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/saved-analyses/${id}/pdf`, { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/pdf")) {
        setError(response.status === 404
          ? "This report is unavailable. Return to the dashboard to open another report."
          : "The report PDF could not be downloaded. Retry Download PDF.");
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `resumepilot-analysis-${id}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      setError("The report PDF could not be downloaded. Check your connection and retry.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass} disabled={pending} onClick={() => void download()}>
          {pending ? "Preparing PDF…" : "Download PDF"}
        </button>
        <p className="text-sm text-slate-700">The PDF includes saved evidence excerpts from your resume.</p>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
