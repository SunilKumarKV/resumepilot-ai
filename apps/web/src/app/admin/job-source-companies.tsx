"use client";

import { useState, type FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { inputClass } from "../../components/form-feedback";

export type Company = { id: string; provider: string; slug: string; displayName: string; enabled: boolean; lastSyncStatus: string | null; lastSyncAt: string | null; permissionBasis: string | null; permissionNote: string };
const endpoint = "/api/admin/job-source-companies";
const providers = ["greenhouse", "lever", "ashby", "smartrecruiters", "recruitee", "career_page"];

export function JobSourceCompanies({ initial }: { initial: Company[] | null }) {
  const [companies, setCompanies] = useState(initial);
  const [error, setError] = useState(initial ? "" : "Could not load company boards.");
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch(endpoint);
    if (!response.ok) throw new Error();
    setCompanies(await response.json() as Company[]);
  }

  async function change(method: string, path: string, body?: object) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint + path, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        setError(response.status === 409 ? "That board is already registered." : "Could not save the company board. Check the fields and try again.");
        return false;
      }
      await load();
      return true;
    } catch {
      setError("Could not refresh company boards. Reload to check the saved status.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await change("POST", "", Object.fromEntries(new FormData(form)))) form.reset();
  }

  return <section aria-labelledby="company-boards" className="mt-6 space-y-4">
    <h2 id="company-boards" className="text-xl font-semibold">Company job boards</h2>
    <form className="grid max-w-xl gap-3" onSubmit={(event) => void add(event)}>
      <label>Provider<select className={inputClass} name="provider">{providers.map((provider) => <option key={provider}>{provider}</option>)}</select></label>
      <label>Board slug or career-page URL<input className={inputClass} name="slug" required maxLength={2048} /></label>
      <label>Company name<input className={inputClass} name="displayName" required maxLength={120} /></label>
      <label>Notes<textarea className={inputClass} name="notes" maxLength={500} /></label>
      <Button type="submit" disabled={busy}>Add disabled board</Button>
    </form>
    {error && <p role="alert">{error}</p>}
    {!companies && !error && <p role="status">Loading company boards…</p>}
    {companies?.length === 0 && <p>No company boards registered.</p>}
    <ul className="space-y-2">{companies?.map((company) => <li className="rounded-lg border border-border p-3" key={company.id}>
      <p className="wrap-anywhere"><strong>{company.displayName}</strong> · {company.provider}/{company.slug}</p>
      <p>{company.enabled ? "Enabled" : "Disabled"} · {company.lastSyncStatus ?? "Awaiting first sync"} {company.lastSyncAt && <time dateTime={company.lastSyncAt}>{company.lastSyncAt}</time>}</p>
      <div className="flex flex-wrap gap-2">
        {company.provider === "career_page" && !company.enabled && <form className="grid gap-2" onSubmit={(event) => {
          event.preventDefault();
          void change("PATCH", `/${company.id}/url`, Object.fromEntries(new FormData(event.currentTarget)));
        }}>
          <label>Career-page URL<input className={inputClass} name="url" type="url" required maxLength={2048} defaultValue={company.slug} /></label>
          <Button type="submit" variant="secondary" disabled={busy}>Update URL</Button>
        </form>}
        {company.enabled ? <Button variant="secondary" disabled={busy} onClick={() => void change("PATCH", `/${company.id}`, { enabled: false })}>Disable</Button> :
          <form className="grid gap-2" onSubmit={(event) => {
            event.preventDefault();
            void change("PATCH", `/${company.id}`, { ...Object.fromEntries(new FormData(event.currentTarget)), enabled: true });
          }}>
            <label>Permission basis<select className={inputClass} name="permissionBasis" required defaultValue={company.permissionBasis ?? ""}>
              <option value="">Choose a basis</option><option value="company_permission">Company permission</option>
              <option value="partner_program">Partner program</option><option value="terms_reviewed">Terms reviewed</option>
            </select></label>
            <label>Permission note<textarea name="permissionNote" className={inputClass} required maxLength={2000} defaultValue={company.permissionNote} /></label>
            <Button type="submit" disabled={busy}>Enable</Button>
          </form>}
        {company.enabled && <p className="wrap-anywhere">{company.permissionBasis} · {company.permissionNote}</p>}
        <Button variant="danger" disabled={busy} onClick={() => {
          if (window.confirm(`Remove ${company.displayName} and close its live listings?`)) void change("DELETE", `/${company.id}`);
        }}>Remove</Button>
      </div>
    </li>)}</ul>
  </section>;
}
