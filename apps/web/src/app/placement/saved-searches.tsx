"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, inputClass, linkClass, readError } from "../../components/form-feedback";
import type { Filters } from "./live-filters";

export type SavedSearch = {
  id: string;
  name: string;
  filters: Record<string, string | string[]>;
  frequency: "daily" | "weekly" | null;
  timezone: string;
  deadlineReminders: boolean;
  nextCheckAt: string | null;
};

function searchHref(filters: SavedSearch["filters"]) {
  return `/placement?${new URLSearchParams(Object.entries(filters).map(([key, value]) =>
    [key, Array.isArray(value) ? value.join(";") : value],
  ))}#live-jobs`;
}

export function SavedSearches({ initial, filters }: { initial: SavedSearch[]; filters: Filters }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function mutate(method: "POST" | "PATCH" | "DELETE", id?: string, body?: object) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/saved-job-searches${id ? `/${id}` : ""}`, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (response.status === 401) router.replace("/login");
      else if (!response.ok) {
        const feedback = await readError(response);
        setError(Object.values(feedback.fields ?? {})[0] || feedback.message);
      } else if (method === "DELETE") {
        setItems((current) => current.filter((item) => item.id !== id));
        setNotice("Saved search deleted.");
      } else {
        const item: SavedSearch = await response.json();
        setItems((current) => [item, ...current.filter((previous) => previous.id !== item.id)]);
        if (method === "POST") setName("");
        setNotice(method === "POST" ? "Search saved." : "Saved search updated.");
      }
    } catch {
      setError("The saved search could not be changed. Try again.");
    } finally {
      setPending(false);
    }
  }

  function update(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutate("PATCH", id, {
      name: fields.get("name"),
      frequency: fields.get("frequency") || null,
      timezone: fields.get("timezone"),
      deadlineReminders: fields.has("deadlineReminders"),
    });
  }

  return <section className="mt-6 rounded-xl border border-stone-200 p-4" aria-labelledby="saved-search-title">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="saved-search-title" className="text-lg font-semibold">Saved searches</h2>
      <Link className={linkClass} href="/placement/alerts">Job alerts</Link>
    </div>
    <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      void mutate("POST", undefined, { name, filters });
    }}>
      <label className="grow">Search name
        <input className={inputClass} required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <button className={buttonClass} disabled={pending} type="submit">Save current search</button>
    </form>
    {notice && <p role="status" className="mt-2">{notice}</p>}
    {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
    {!items.length && <p className="mt-3 text-sm">Save the filters currently applied in Live Jobs to reopen them later. Alerts are off for new searches.</p>}
    <ul className="mt-4 space-y-4">
      {items.map((item) => <li key={item.id} className="rounded-lg border border-stone-200 p-3">
        <h3 className="font-semibold">{item.name}</h3>
        <Link className={linkClass} href={searchHref(item.filters)}>Open saved search</Link>
        <form onSubmit={(event) => update(event, item.id)}>
          <fieldset disabled={pending} className="mt-2 grid gap-3 sm:grid-cols-3">
            <label>Saved search name
              <input name="name" className={inputClass} required maxLength={80} defaultValue={item.name} />
            </label>
            <label>Job alert digest
              <select name="frequency" className={inputClass} defaultValue={item.frequency ?? ""}>
                <option value="">Off</option><option value="daily">Daily</option><option value="weekly">Weekly</option>
              </select>
            </label>
            <label>Timezone
              <input name="timezone" className={inputClass} required maxLength={80}
                placeholder="Asia/Kolkata" defaultValue={item.timezone} />
            </label>
            <label className="flex items-center gap-2 sm:col-span-3">
              <input type="checkbox" name="deadlineReminders" defaultChecked={item.deadlineReminders} />
              Remind me when my tracked jobs are close to their application deadline
            </label>
            {item.nextCheckAt && <p className="text-sm sm:col-span-3">Next digest check · {new Intl.DateTimeFormat("en", {
              dateStyle: "medium", timeStyle: "short", timeZone: item.timezone,
            }).format(new Date(item.nextCheckAt))} ({item.timezone})</p>}
            <div className="flex flex-wrap gap-3 sm:col-span-3">
              <button className={buttonClass} type="submit">Save search settings</button>
              <button className={linkClass} type="button" onClick={() => void mutate("PATCH", item.id, { filters })}>Replace with current filters</button>
              <button className="font-semibold text-red-800" type="button" onClick={() => {
                if (window.confirm(`Delete the saved search “${item.name}”?`)) void mutate("DELETE", item.id);
              }}>Delete saved search</button>
            </div>
          </fieldset>
        </form>
      </li>)}
    </ul>
  </section>;
}
