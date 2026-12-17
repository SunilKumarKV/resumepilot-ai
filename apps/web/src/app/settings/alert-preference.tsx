"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { candidateApi } from "../../lib/candidate-api";

export function AlertPreference({ verified, initial }: { verified: boolean; initial: boolean }) {
  const [enabled, setEnabled] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setPending(true);
    setError("");
    try {
      await candidateApi("/notifications/preferences", "PATCH", { emailEnabled: !enabled });
      setEnabled(!enabled);
      toast.success(enabled ? "Job alert emails disabled." : "Job alert emails enabled.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Preference could not be saved.");
    } finally {
      setPending(false);
    }
  }

  return <section aria-labelledby="notification-preferences" className="mt-6 border-t border-border pt-4">
    <h2 id="notification-preferences" className="text-lg font-semibold">Notification preferences</h2>
    <p className="my-2 text-sm text-ink-muted">{verified ? "Choose whether to receive emails for your saved job alerts." : "Verify your email to enable job alert emails. In-app alerts remain available."}</p>
    <Button variant="secondary" disabled={!verified && !enabled} loading={pending} onClick={() => void toggle()}>
      {enabled ? "Disable job alert emails" : "Enable job alert emails"}
    </Button>
    {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
  </section>;
}
