"use client";

import { useState } from "react";
import { Button } from "../../components/ui/button";

export type JobSyncItem = {
  source: string; label: string; enabled: boolean; lastSyncAt: string | null; outcome: string | null;
  opened: number; updated: number; closed: number; error: string | null;
};

export function JobSyncStatus({ initial }: { initial: JobSyncItem[] | null }) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [force, setForce] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const path = "/api/admin/job-sync";

  async function action(source?: string) {
    setBusy(true);
    if (source) setForce(false);
    setMessage("");
    setError("");
    try {
      const response = source ? await fetch(`${path}/${encodeURIComponent(source)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force }),
      }) : await fetch(path);
      if (!response.ok) throw new Error();
      if (source) setMessage("Sync requested. Refresh status to see its outcome.");
      else setItems(await response.json() as JobSyncItem[]);
    } catch { setError("Job sync status could not be updated. Try again."); }
    finally { setBusy(false); }
  }

  return <section aria-labelledby="job-sync-heading" className="mt-6 space-y-3">
    <h2 id="job-sync-heading" className="text-xl font-semibold">Job sync status</h2>
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" disabled={busy} onClick={() => void action()}>Refresh status</Button>
      <label><input type="checkbox" checked={force} onChange={(event) => setForce(event.target.checked)} /> Bypass minimum interval and mass-close guard for the next run</label>
    </div>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!items && <p>Job sync status is unavailable.</p>}
    <ul className="space-y-2">{items?.map((item) => <li key={item.source} className="space-y-2 rounded-lg border border-border p-3">
      <p><strong>{item.label}</strong> · {item.enabled ? "Enabled" : "Disabled"}</p>
      <p>Last sync {item.lastSyncAt ? <time dateTime={item.lastSyncAt}>{item.lastSyncAt}</time> : "never"} · {item.outcome ?? "No runs"}</p>
      <p>Opened {item.opened} · Refreshed {item.updated} · Closed {item.closed}{item.error && ` · Error ${item.error}`}</p>
      {item.error === "mass_close_blocked" && <p>Missing listings stayed open because too many disappeared in one sync.</p>}
      <Button variant="secondary" disabled={busy || !item.enabled} aria-label={`Run now for ${item.label}`}
        onClick={() => void action(item.source)}>Run now</Button>
    </li>)}</ul>
  </section>;
}
