"use client";

import { useState, type FormEvent } from "react";
import { inputClass } from "../../components/form-feedback";
import { Button } from "../../components/ui/button";

export function SuggestCompany() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const response = await fetch("/api/company-suggestions", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      if (!response.ok) throw new Error();
      setStatus("Career page submitted for review.");
      form.reset();
    } catch { setError("Could not submit the suggestion. Check the company name and HTTPS URL."); }
    finally { setBusy(false); }
  }
  return <section id="suggest-company" aria-labelledby="suggest-company-title" className="mt-6 space-y-3">
    <h2 id="suggest-company-title" className="text-xl font-semibold">Suggest a company career page</h2>
    <form className="grid max-w-lg gap-2" onSubmit={(event) => void submit(event)}>
      <label>Company name<input className={inputClass} name="displayName" required maxLength={120} /></label>
      <label>Career-page URL<input className={inputClass} name="url" type="url" required maxLength={2048} /></label>
      <Button type="submit" disabled={busy}>Submit for review</Button>
    </form>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
