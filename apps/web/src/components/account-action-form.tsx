"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "./ui/button";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { PasswordInput } from "./ui/password-input";
import { useFormValidation } from "./ui/use-form-validation";
import { linkClass, readError, type FormError } from "./form-feedback";

const success = {
  "request-reset": "If an account uses that email, a reset link will be sent.",
  reset: "Password updated. Sign in with your new password.",
  verify: "Email verified.",
};

export function AccountActionForm({ action }: { action: keyof typeof success }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<FormError | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const validation = useFormValidation(error?.fields, pending);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validate(event.currentTarget)) return;
    validation.resetServerErrors();
    const email = new FormData(event.currentTarget).get("email");
    const token = new URLSearchParams(location.hash.slice(1)).get("token");
    if (action !== "request-reset" && !token) {
      setError({ message: "Open the link from your email or request a new link." });
      return;
    }
    setPending(true);
    setError(null);
    try {
      const body = action === "request-reset" ? { email } : action === "reset" ? { token, password } : { token };
      const response = await fetch(`/api/auth/${action}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setDone(true);
      setPassword("");
      window.history.replaceState(null, "", location.pathname);
    } catch {
      setError({ message: "The request could not be completed. Try again." });
    } finally {
      setPending(false);
    }
  }

  return <>
    {!done && <form {...validation.formProps} onSubmit={submit} aria-busy={pending} className="space-y-4">
      {action === "request-reset" && <Field label="Email" error={validation.fields.email}>
        <Input id="email" name="email" type="email" autoComplete="email" maxLength={254} required />
      </Field>}
      {action === "reset" && <Field label="New password" hint="Use at least 12 characters." error={validation.fields.password}>
        <PasswordInput id="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required showStrength
          value={password} onChange={(event) => setPassword(event.target.value)} />
      </Field>}
      {action === "verify" && <p>Confirm that you want to verify this email address.</p>}
      <Button type="submit" loading={pending}>{action === "request-reset" ? "Send reset link" : action === "reset" ? "Update password" : "Verify email"}</Button>
    </form>}
    {done && <p role="status" className="text-link">{success[action]}</p>}
    {error && <p role="alert" className="mt-3 text-danger">{error.message}</p>}
    <div className="mt-5 flex flex-wrap gap-4">
      <Link href="/login" className={linkClass}>Back to sign in</Link>
      {action === "reset" && <Link href="/forgot-password" className={linkClass}>Request a new reset link</Link>}
      {action === "verify" && <Link href="/settings" className={linkClass}>Open account settings</Link>}
    </div>
  </>;
}
