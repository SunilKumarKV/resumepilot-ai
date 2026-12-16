"use client";

import { expireSession } from "../../lib/session-feedback";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { EmptyState } from "../../components/ui/empty-state";
import { toast } from "sonner";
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
  const [items, setItems] = useState(initial);
  const [visibleItems, previewChange] = useOptimistic(items, (current, action: { id: string; item?: SavedSearch }) =>
    action.item ? [action.item, ...current.filter(({ id }) => id !== action.id)] : current.filter(({ id }) => id !== action.id));
  const [changing, startChange] = useTransition();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function mutate(method: "POST" | "PATCH" | "DELETE", id?: string, body?: Partial<SavedSearch>) {
    if (pending || changing) return;
    setPending(true);
    setError("");
    const original = items.find((item) => item.id === id);
    const optimisticId = id ?? crypto.randomUUID();
    startChange(async () => {
      if (method === "DELETE") previewChange({ id: optimisticId });
      else {
        const item: SavedSearch = original ?? {
          id: optimisticId, name: "", filters: {}, frequency: null, timezone: "UTC", deadlineReminders: false, nextCheckAt: null,
        };
        previewChange({ id: optimisticId, item: { ...item, ...body } });
      }
      try {
        const response = await fetch(`/api/saved-job-searches${id ? `/${id}` : ""}`, {
          method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        if (response.status === 401) expireSession();
        else if (!response.ok) {
          const feedback = await readError(response);
          const message = Object.values(feedback.fields ?? {})[0] || feedback.message;
          setError(message);
          toast.error(message);
        } else if (method === "DELETE") {
          setItems((current) => current.filter((item) => item.id !== id));
          toast.success("Saved search deleted.");
        } else {
          const item: SavedSearch = await response.json();
          setItems((current) => [item, ...current.filter((previous) => previous.id !== item.id)]);
          if (method === "POST") setName("");
          const message = method === "POST" ? "Search saved." : "Saved search updated.";
          toast.success(message);
        }
      } catch {
        toast.error("The saved search could not be changed. Try again.");
      } finally {
        setPending(false);
      }
    });
  }

  function update(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutate("PATCH", id, {
      name: String(fields.get("name") ?? ""),
      frequency: fields.get("frequency") === "daily" ? "daily" : fields.get("frequency") === "weekly" ? "weekly" : null,
      timezone: String(fields.get("timezone") ?? ""),
      deadlineReminders: fields.has("deadlineReminders"),
    });
  }

  return <section className="mt-6 rounded-xl border border-border p-4" aria-labelledby="saved-search-title">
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
      <button className={buttonClass} disabled={pending || changing} type="submit">Save current search</button>
    </form>
    {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
    {!visibleItems.length && <EmptyState message="You have no saved searches." action={{ label: "Search live jobs", href: "#live-jobs" }} />}
    <ul className="mt-4 space-y-4">
      {visibleItems.map((item) => !items.some(({ id }) => id === item.id)
        ? <li key={item.id} className="rounded-lg border border-border p-3" aria-busy="true">
          <h3 className="font-semibold">{item.name}</h3>
          <p role="status" className="text-sm text-ink-muted">Saving search…</p>
        </li>
        : <li key={item.id} className="rounded-lg border border-border p-3">
        <h3 className="font-semibold">{item.name}</h3>
        <Link className={linkClass} href={searchHref(item.filters)}>Open saved search</Link>
        <form onSubmit={(event) => update(event, item.id)}>
          <fieldset disabled={pending || changing} className="mt-2 grid gap-3 sm:grid-cols-3">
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
            {item.nextCheckAt && !changing && <p className="text-sm sm:col-span-3">Next digest check · {new Intl.DateTimeFormat("en", {
              dateStyle: "medium", timeStyle: "short", timeZone: item.timezone,
            }).format(new Date(item.nextCheckAt))} ({item.timezone})</p>}
            <div className="flex flex-wrap gap-3 sm:col-span-3">
              <button className={buttonClass} type="submit">Save search settings</button>
              <button className={linkClass} type="button" onClick={() => void mutate("PATCH", item.id, { filters })}>Replace with current filters</button>
              <button className="font-semibold text-danger" type="button" onClick={() => {
                if (window.confirm(`Delete the saved search “${item.name}”?`)) void mutate("DELETE", item.id);
              }}>Delete saved search</button>
            </div>
          </fieldset>
        </form>
      </li>)}
    </ul>
  </section>;
}
