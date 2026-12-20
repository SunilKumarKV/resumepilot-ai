"use client";

import { useState } from "react";
import { Button } from "../../components/ui/button";
import { detectPreviewIdentity } from "./contact-preview";

export function ContactPreviewPanel({ text }: { text: string }) {
  const { name, address } = detectPreviewIdentity(text);
  const [confirmed, setConfirmed] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  if ((!name && !address) || dismissed) return null;
  return <section aria-labelledby="identity-preview-title" className="mt-4 space-y-2 rounded-xl border border-border p-4">
    <h3 id="identity-preview-title" className="font-semibold">Name and address preview</h3>
    <p>{confirmed ? "Confirmed for this preview only." : "Detected, please confirm."} These suggestions are never saved to your profile.</p>
    <dl className="space-y-1 text-sm">
      {name && <div><dt>Name</dt><dd className="wrap-anywhere">{name}</dd></div>}
      {address && <div><dt>Address</dt><dd className="wrap-anywhere">{address}</dd></div>}
    </dl>
    {!confirmed && <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={() => setConfirmed(true)}>Confirm for this preview</Button>
      <Button variant="ghost" onClick={() => setDismissed(true)}>Dismiss</Button>
    </div>}
  </section>;
}
