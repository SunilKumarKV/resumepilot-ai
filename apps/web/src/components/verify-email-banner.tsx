"use client";

import { useState } from "react";
import { readError } from "./form-feedback";
import { Button } from "./ui/button";

export function VerifyEmailBanner() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function resend() {
    setPending(true);
    setError("");
    setSent(false);
    try {
      const response = await fetch("/api/auth/resend-verification", { method: "POST" });
      if (response.ok) setSent(true);
      else setError((await readError(response)).message);
    } catch {
      setError("Could not send the verification link. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <section aria-labelledby="verify-email-title" className="mb-5 rounded-xl border border-border-strong bg-tint p-4">
    <h2 id="verify-email-title" className="font-semibold">Verify your email</h2>
    <p className="my-2 text-sm">Open the verification link sent to your email. You can continue using ResumePilot in the meantime.</p>
    <Button variant="secondary" loading={pending} onClick={() => void resend()}>Resend verification link</Button>
    {sent && <p role="status" className="mt-2 text-link">Check your inbox for the verification link.</p>}
    {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
  </section>;
}
