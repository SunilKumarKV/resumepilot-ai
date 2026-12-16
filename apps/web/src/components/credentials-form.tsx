"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { linkClass, readError } from "./form-feedback";
import { Button } from "./ui/button";
import { Field } from "./ui/field";
import { PasswordInput } from "./ui/password-input";
import { useFormValidation } from "./ui/use-form-validation";
import { Input } from "./ui/input";
import type { FormError } from "./form-feedback";

export function CredentialsForm({ mode, startResume = false, returnTo }: { mode: "register" | "login"; startResume?: boolean; returnTo?: string }) {
  const register = mode === "register";
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<FormError | null>(null);
  const [pending, setPending] = useState(false);
  const validation = useFormValidation(error?.fields, pending);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validate(event.currentTarget)) return;
    validation.resetServerErrors();
    setError(null);
    setPending(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(register ? { email, password, displayName } : { email, password }),
      });
      if (!response.ok) {
        setError(await readError(response));
        setPassword("");
        setPending(false);
        return;
      }
      router.replace(register ? `/login?registered=1${startResume ? "&next=resumes" : ""}` : returnTo ?? (startResume ? "/resumes" : "/profile"));
      router.refresh();
    } catch {
      setError({ message: "The server could not be reached. Try again." });
      setPending(false);
    }
  }

  return (
    <>
      <form {...validation.formProps} onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="space-y-5">
          {register && (
            <Field label="Display name" error={validation.fields.displayName}>
              <Input id="displayName" name="displayName" autoComplete="name" required maxLength={80}
                value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
            </Field>
          )}
          <Field label="Email" error={validation.fields.email}>
            <Input id="email" name="email" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete={register ? "email" : "username"} required maxLength={254}
              value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Field label="Password" hint={register ? "Use at least 12 characters." : undefined} error={validation.fields.password}>
            <PasswordInput id="password" name="password" showStrength={register} autoComplete={register ? "new-password" : "current-password"}
              required minLength={register ? 12 : undefined} maxLength={128}
              value={password} onChange={(event) => setPassword(event.target.value)} />
          </Field>
          {error && <p role="alert" className="text-sm font-medium text-danger">{error.message}</p>}
          <Button type="submit" loading={pending}>
            {pending ? (register ? "Creating account…" : "Signing in…") : (register ? "Create account" : "Sign in")}
          </Button>
        </fieldset>
      </form>
      {!register && <Link href="/forgot-password" className={`${linkClass} mt-4 inline-block text-sm`}>Forgot password?</Link>}
      <p className="mt-6 text-sm text-ink-muted">
        {register ? "Already have an account? " : "New to ResumePilot AI? "}
        <Link className={linkClass} href={`${register ? "/login" : "/register"}${startResume ? "?next=resumes" : ""}`}>{register ? "Sign in" : "Create an account"}</Link>
      </p>
    </>
  );
}
