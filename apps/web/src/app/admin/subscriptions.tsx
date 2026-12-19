"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { candidateApi } from "../../lib/candidate-api";
import { Button } from "../../components/ui/button";

type Subscription = { id: string; userId: string; provider: string; interval: string; state: string; plan: string; paidThrough: string | null };
type Reconciliation = { reference: string; provider: string; category: string; attempts: number; createdAt: string; finishedAt: string | null };
type Directory = { page: number; total: number; items: Subscription[]; errors: Reconciliation[] };

export function SubscriptionDirectory() {
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ data?: Directory; error?: boolean }>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let live = true;
    void candidateApi<Directory>(`/admin/subscriptions?page=${page}`).then((data) => { if (live) setResult({ data }); })
      .catch(() => { if (live) setResult({ error: true }); });
    return () => { live = false; };
  }, [page, refresh]);

  function reload() { setResult(undefined); setRefresh((value) => value + 1); }
  async function retry(event: Reconciliation) {
    setPending(true);
    try {
      await candidateApi(`/admin/subscriptions/events/${event.provider}/${event.reference}/retry`, "POST");
      toast.success("Reconciliation queued.");
      reload();
    } catch (error) { toast.error((error as Error).message); }
    finally { setPending(false); }
  }
  function changePage(page: number) { setResult(undefined); setPage(page); }

  return <section aria-labelledby="subscriptions-heading" className="grid gap-3">
    <h2 id="subscriptions-heading" className="text-xl font-semibold">Subscriptions</h2>
    {!result && <p role="status">Loading subscriptions…</p>}
    {result?.error && <div><p role="alert">Subscriptions could not be loaded.</p>
      <Button variant="secondary" onClick={reload}>Retry</Button></div>}
    {result?.data && <>
      {result.data.items.length === 0 ? <p>No subscriptions have been started.</p> :
        <ul className="grid gap-2">{result.data.items.map((row) => <li key={row.id} className="wrap-anywhere rounded-lg border border-border p-3">
          <strong>{row.plan}</strong> · {row.provider} · {row.interval} · {row.state.replaceAll("_", " ")}
          <p className="text-sm text-ink-muted">Account {row.userId} · Subscription {row.id}</p>
          {row.paidThrough && <p className="text-sm">Paid through {new Date(row.paidThrough).toISOString().slice(0, 10)} UTC</p>}
        </li>)}</ul>}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous</Button>
        <span>Page {page} · {result.data.total} records</span>
        <Button size="sm" variant="secondary" disabled={page * 20 >= result.data.total} onClick={() => changePage(page + 1)}>Next</Button>
      </div>
      <h3 className="font-semibold">Recent reconciliation errors</h3>
      {result.data.errors.length === 0 ? <p>No errors recorded.</p> :
        <ul className="grid gap-2">{result.data.errors.map((event) =>
          <li key={event.provider + event.reference} className="wrap-anywhere rounded-lg border border-border p-3">
            <p>{event.provider} · {event.category.replaceAll("_", " ")} · {event.attempts} attempts</p>
            <p className="text-sm text-ink-muted">{event.reference} · {new Date(event.createdAt).toISOString()}</p>
            {event.finishedAt && <Button variant="secondary" size="sm" loading={pending} onClick={() => void retry(event)}>Queue reconciliation retry</Button>}
          </li>)}</ul>}
    </>}
  </section>;
}
