"use client";

import { ValueMeter } from "../../components/ui/value-meter";
import { InvoiceLinks } from "./invoice-links";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { candidateApi } from "../../lib/candidate-api";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";

type Offer = { provider: string; interval: string; amount: number; currency: string; totalCount: number | null };
type Subscription = { id: string; provider: string; interval: string; state: string; paidThrough: string | null;
  checkoutUrl: string | null; canCancel: boolean; blocksCheckout: boolean };
type Billing = { plan: string; limit: number; remaining: number; resetsAt: string; offers: Offer[]; subscriptions: Subscription[];
  payments: { id: string; state: string; amount: number; currency: string; invoiceUrl: string | null; occurredAt: string }[] };

const days = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const date = (value: string) => days.format(new Date(value));
const providerNames: Record<string, string> = { stripe: "Stripe", razorpay: "Razorpay", fake: "Simulated checkout" };

function money(amount: number, currency: string) {
  const format = new Intl.NumberFormat("en", { style: "currency", currency });
  return format.format(amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}

export function BillingPanel({ pendingReturn }: { pendingReturn: boolean }) {
  const [billing, setBilling] = useState<Billing>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<
    { offer: Offer } | { cancellation: Subscription } | null
  >(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    void candidateApi<Billing>("/billing").then((updated) => {
      if (!current) return;
      setBilling(updated);
      setError("");
    }).catch(() => {
      if (current) setError("Billing status could not be loaded.");
    });
    return () => { current = false; };
  }, [revision]);

  function refresh() { setRevision((value) => value + 1); }

  async function checkout(offer: Offer) {
    setBusy(true);
    try {
      const { url } = await candidateApi<{ url: string }>("/billing/checkout", "POST", { provider: offer.provider, interval: offer.interval });
      window.location.assign(url);
    } catch (error) {
      toast.error((error as Error).message);
      setBusy(false);
      setConfirmation(null);
      refresh();
    }
  }

  async function cancel(subscription: Subscription) {
    setBusy(true);
    try {
      const result = await candidateApi<{ accessEndsAt: string | null }>(`/billing/${subscription.id}/cancel`, "POST");
      toast.success(result.accessEndsAt ? `Renewal cancelled. Premium access ends ${date(result.accessEndsAt)} UTC.` : "Subscription cancelled.");
      setConfirmation(null);
      refresh();
    } catch (error) {
      toast.error((error as Error).message);
      refresh();
    } finally { setBusy(false); }
  }

  const subscription = billing?.subscriptions[0];
  return <section className="mt-6 grid gap-3 rounded-ui-panel border border-border bg-surface-muted p-4 sm:p-5" aria-labelledby="billing-heading">
    <h2 id="billing-heading" className="text-lg font-semibold">Plan and billing</h2>
    {error && <div className="flex flex-wrap items-center gap-2"><p role="alert">{error}</p>
      <Button variant="secondary" size="sm" onClick={refresh}>Retry</Button></div>}
    {!billing && !error && <p role="status">Loading billing status…</p>}
    {billing && <>
      <div className="space-y-3 rounded-ui-control border border-border bg-surface p-3">
        <p role="status"><strong className="font-semibold text-link">{billing.plan}</strong> · {billing.remaining} of {billing.limit} AI requests remaining.
          Resets {date(billing.resetsAt)} at 00:00 UTC.</p>
        <ValueMeter label="AI requests remaining" value={billing.remaining} maximum={billing.limit} />
      </div>
      {billing.offers.length > 0 && (pendingReturn || subscription?.state === "pending") && billing.plan !== "Premium" &&
        <p>Checkout pending. Premium is available after the provider confirms payment.</p>}
      {subscription && <p>{providerNames[subscription.provider]} · {subscription.state.replaceAll("_", " ")}
        {subscription.paidThrough && <> · {subscription.state === "active" ? "Paid through / next renewal" : "Premium access through"} {date(subscription.paidThrough)} UTC</>}</p>}
      {subscription?.state === "checkout_uncertain" && <p>The provider has not confirmed the checkout status. Contact support before retrying.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={refresh}>Refresh billing status</Button>
        {subscription?.checkoutUrl && <a className="rounded-md px-2 py-1 font-semibold text-link underline" href={subscription.checkoutUrl}>Resume checkout</a>}
        {subscription?.canCancel && <Button variant="danger" size="sm" onClick={() => setConfirmation({ cancellation: subscription })}>
          Cancel subscription
        </Button>}
      </div>
      {(!subscription?.blocksCheckout || billing.offers.length === 0) && <div className="grid gap-2 sm:grid-cols-2">
        {billing.offers.length ? billing.offers.map((offer) => <div key={offer.provider + offer.interval} className="grid gap-2 rounded-lg border border-border p-3">
          <p><strong>{providerNames[offer.provider]}</strong> · {money(offer.amount, offer.currency)} per {offer.interval}</p>
          {offer.totalCount && <p className="text-sm text-ink-muted">Up to {offer.totalCount} billing cycles.</p>}
          <Button variant="secondary" onClick={() => setConfirmation({ offer })}>
            Sandbox {offer.interval === "month" ? "monthly" : "yearly"} checkout
          </Button>
        </div>) : <p>Paid plans are not available yet.</p>}
      </div>}
      <h3 className="font-semibold">Payment history</h3>
      {billing.payments.length ? <ul className="grid gap-2">{billing.payments.map((payment) =>
        <li key={payment.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2">
          <span>{date(payment.occurredAt)} · {money(payment.amount, payment.currency)} · {payment.state}</span>
          {payment.invoiceUrl && <a className="font-semibold text-link underline" href={payment.invoiceUrl} rel="noreferrer">Provider invoice</a>}
        </li>)}</ul> : <p>No payments recorded.</p>}
      {!!billing.payments.length && <InvoiceLinks paymentIds={billing.payments.map(({ id, state }) => `${id}:${state}`).join(",")} />}
    </>}
    <Dialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open) setConfirmation(null); }} dismissible={!busy}
      title={confirmation && "offer" in confirmation ? "Continue to sandbox checkout?" : "Cancel subscription?"}>
      {confirmation && "offer" in confirmation ? <p>Continue to {providerNames[confirmation.offer.provider]} for a test payment.
        The sandbox plan renews every {confirmation.offer.interval} at {money(confirmation.offer.amount, confirmation.offer.currency)} until cancelled or the configured cycle limit is reached.</p>
        : <p>Recurring billing stops when the provider confirms cancellation. You can use Premium through the current paid period.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => setConfirmation(null)}>Go back</Button>
        {confirmation && "offer" in confirmation ?
          <Button loading={busy} onClick={() => void checkout(confirmation.offer)}>Continue</Button> :
          confirmation && <Button variant="danger" loading={busy} onClick={() => void cancel(confirmation.cancellation)}>Confirm cancellation</Button>}
      </div>
    </Dialog>
  </section>;
}
