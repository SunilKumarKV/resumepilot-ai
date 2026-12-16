"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../components/ui/button";
import { Dialog } from "../../../components/ui/dialog";
import { readError } from "../../../components/form-feedback";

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
      <button type="button" className="font-semibold text-danger underline" onClick={() => setConfirming(true)}>
        Delete saved analysis
      </button>
      <Dialog open={confirming} onOpenChange={setConfirming} dismissible={!deleting} title="Delete saved report"
        description="Delete this saved analysis and its evidence?">
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" loading={deleting} onClick={() => void remove()}>
            {deleting ? "Deleting…" : "Delete report"}
          </Button>
          <Button variant="secondary" disabled={deleting} onClick={() => setConfirming(false)}>Cancel</Button>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      </Dialog>
    </div>
  );
}
