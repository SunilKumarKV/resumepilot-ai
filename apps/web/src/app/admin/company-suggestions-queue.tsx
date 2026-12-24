"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../components/ui/button";

export type CompanySuggestion = { id: string; url: string; displayName: string; host: string };

export function CompanySuggestionsQueue({ initial }: { initial: CompanySuggestion[] | null }) {
  const router = useRouter();
  const [reviewed, setReviewed] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = initial?.filter(({ id }) => !reviewed.includes(id));
  async function review(id: string, status: "approved" | "rejected") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/company-suggestions/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }) });
      if (!response.ok) throw new Error();
      setReviewed((current) => [...current, id]);
      router.refresh();
    } catch { setError("The suggestion could not be reviewed. Reload to check its status."); }
    finally { setBusy(false); }
  }
  return <section aria-labelledby="company-suggestion-queue" className="mt-6 space-y-3">
    <h2 id="company-suggestion-queue" className="text-xl font-semibold">Career page suggestions</h2>
    {error && <p role="alert">{error}</p>}
    {!pending ? <p role="alert">The suggestions queue could not be loaded.</p> : !pending.length && <p>No pending suggestions.</p>}
    <ul className="space-y-2">{pending?.map((suggestion) => <li key={suggestion.id} className="space-y-2 rounded-lg border border-border p-3">
      <p className="wrap-anywhere"><strong>{suggestion.displayName}</strong> · {suggestion.url}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => void review(suggestion.id, "approved")}>Approve as disabled</Button>
        <Button variant="ghost" disabled={busy} onClick={() => void review(suggestion.id, "rejected")}>Reject</Button>
      </div>
    </li>)}</ul>
  </section>;
}
