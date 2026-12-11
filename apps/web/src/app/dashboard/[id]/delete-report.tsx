"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { linkClass, readError } from "../../../components/form-feedback";

export function DeleteReport({ id }: { id: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(`/api/saved-analyses/${id}`, { method: "DELETE" });
      if (response.status === 401) router.replace("/login");
      else if (response.ok) {
        router.replace("/dashboard");
        router.refresh();
      } else setError((await readError(response)).message);
    } catch {
      setError("The report could not be deleted. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mt-5">
      {confirming ? (
        <section aria-label="Delete saved report" className="space-y-3 rounded-lg border border-red-200 p-4">
          <p>Delete this saved analysis and its evidence?</p>
          <button type="button" disabled={deleting} onClick={() => void remove()}
            className="mr-4 rounded-lg bg-red-800 px-4 py-2 font-semibold text-white disabled:opacity-60">
            {deleting ? "Deleting…" : "Delete report"}
          </button>
          <button type="button" className={linkClass} disabled={deleting} onClick={() => setConfirming(false)}>Cancel</button>
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        </section>
      ) : (
        <button type="button" className="font-semibold text-red-800 underline" onClick={() => setConfirming(true)}>
          Delete saved analysis
        </button>
      )}
    </div>
  );
}
