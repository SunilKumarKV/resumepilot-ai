"use client";

import { useEffect, useState } from "react";
import { candidateApi } from "../../lib/candidate-api";

type Invoice = { id: string; paymentId: string; sandbox: boolean };
export function InvoiceLinks({ paymentIds }: { paymentIds: string }) {
  const [invoices, setInvoices] = useState<Invoice[]>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void candidateApi<Invoice[]>("/billing/invoices").then(
      (data) => { if (active) setInvoices(data); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [paymentIds, retry]);

  if (error) return <p role="alert">Invoices could not be loaded.{" "}
    <button type="button" className="text-link underline" onClick={() => { setError(false); setRetry((value) => value + 1); }}>Retry invoices</button>
  </p>;
  if (!invoices?.length) return null;
  return <section aria-label="Subscription invoices" className="space-y-2">
    <h3 className="font-semibold">Subscription invoice PDFs</h3>
    <ul className="list-disc ps-5">
      {invoices.map(({ id, sandbox }) => <li key={id}>
        <a className="break-words text-link underline" href={`/api/billing/invoices/${id}`}>{sandbox ? "Download sandbox invoice PDF" : "Download invoice PDF"}</a>
        <span className="ms-2 text-sm text-ink-muted">Reference ending {id.slice(-8)}</span>
      </li>)}
    </ul>
  </section>;
}
