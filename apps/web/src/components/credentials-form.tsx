"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, FieldError, fieldFeedback, inputClass, linkClass, readError } from "./form-feedback";
import type { FormError } from "./form-feedback";

export function CredentialsForm({ mode, startResume = false }: { mode: "register" | "login"; startResume?: boolean }) {
  const register = mode === "register";
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<FormError | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
      router.replace(register ? `/login?registered=1${startResume ? "&next=resumes" : ""}` : startResume ? "/resumes" : "/profile");
      router.refresh();
    } catch {
      setError({ message: "The server could not be reached. Try again." });
      setPending(false);
    }
  }

  return (
    <>
      <form onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="space-y-5">
          {register && (
            <div>
              <label htmlFor="displayName" className="font-medium">Display name</label>
              <input id="displayName" name="displayName" autoComplete="name" required maxLength={80}
                className={inputClass} value={displayName} onChange={(event) => setDisplayName(event.target.value)}
                {...fieldFeedback("displayName", error)} />
              <FieldError name="displayName" error={error?.fields?.displayName} />
            </div>
          )}
          <div>
            <label htmlFor="email" className="font-medium">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required maxLength={254}
              className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)}
              {...fieldFeedback("email", error)} />
            <FieldError name="email" error={error?.fields?.email} />
          </div>
          <div>
            <label htmlFor="password" className="font-medium">Password</label>
            <input id="password" name="password" type="password" autoComplete={register ? "new-password" : "current-password"}
              required minLength={register ? 12 : undefined} maxLength={128} className={inputClass}
              value={password} onChange={(event) => setPassword(event.target.value)}
              {...fieldFeedback("password", error, register ? "password-hint" : undefined)} />
            {register && <p id="password-hint" className="mt-1 text-sm text-slate-600">Use at least 12 characters.</p>}
            <FieldError name="password" error={error?.fields?.password} />
          </div>
          {error && <p role="alert" className="text-sm font-medium text-red-800">{error.message}</p>}
          <button type="submit" className={buttonClass}>
            {pending ? (register ? "Creating account…" : "Signing in…") : (register ? "Create account" : "Sign in")}
          </button>
        </fieldset>
      </form>
      <p className="mt-6 text-sm text-slate-700">
        {register ? "Already have an account? " : "New to ResumePilot AI? "}
        <Link className={linkClass} href={`${register ? "/login" : "/register"}${startResume ? "?next=resumes" : ""}`}>{register ? "Sign in" : "Create an account"}</Link>
      </p>
    </>
  );
}
