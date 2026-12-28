"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { readError, type FormError } from "../../components/form-feedback";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";
import { PasswordInput } from "../../components/ui/password-input";
import { useFormValidation } from "../../components/ui/use-form-validation";
import { VerifyEmailBanner } from "../../components/verify-email-banner";

export type AccountDetails = {
  email: string; displayName: string; verified: boolean;
  sessions: { createdAt: string; expiresAt: string; current: boolean }[];
};

const sections = {
  name: { title: "Display name", method: "PATCH", path: "/name", button: "Save display name" },
  email: { title: "Email address", method: "PATCH", path: "/email", button: "Change email" },
  password: { title: "Password", method: "PATCH", path: "/password", button: "Change password" },
  remove: { title: "Delete account", method: "DELETE", path: "", button: "Permanently delete my account" },
};

function ChangeForm({ mode, value }: { mode: keyof typeof sections; value?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const validation = useFormValidation(error?.fields, pending);
  const { title, method, path, button } = sections[mode];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!validation.validate(form)) return;
    validation.resetServerErrors();
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/account${path}`, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      form.reset();
      if (mode === "remove" || mode === "password") {
        toast.success(mode === "remove" ? "Account deleted." : "Password changed. Sign in again.");
        router.replace("/login");
      } else {
        toast.success(mode === "email" ? "Check the new inbox for a verification link. Your current address remains active until you verify the new one." : "Display name updated.");
      }
      router.refresh();
    } catch {
      setError({ message: "Your request could not be completed. Try again." });
    } finally {
      setPending(false);
    }
  }

  const isName = mode === "name";
  const isEmail = mode === "email";
  return <form {...validation.formProps} onSubmit={submit} aria-busy={pending} className="space-y-3">
    <fieldset disabled={pending} className="space-y-3">
      {(isName || isEmail) && <Field label={title} error={validation.fields[isName ? "displayName" : "email"]}>
        <Input id={isName ? "displayName" : "email"} name={isName ? "displayName" : "email"}
          type={isEmail ? "email" : "text"} autoComplete={isEmail ? "email" : "name"} maxLength={isEmail ? 254 : 80}
          defaultValue={value} required />
      </Field>}
      {!isName && <Field label="Current password" error={validation.fields.currentPassword}>
        <PasswordInput id={`${mode}-current`} name="currentPassword" autoComplete="current-password" maxLength={128} required />
      </Field>}
      {mode === "password" && <Field label="New password" error={validation.fields.password} hint="Use at least 12 characters.">
        <PasswordInput id="new-password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required />
      </Field>}
      <Button type="submit" variant={mode === "remove" ? "danger" : isName ? "primary" : "secondary"} loading={pending}>{button}</Button>
    </fieldset>
    {error && <p role="alert" className="text-danger">{error.message}</p>}
  </form>;
}

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function SettingsForm({ account }: { account: AccountDetails }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [working, setWorking] = useState<"export" | "sessions" | null>(null);

  async function action(type: "export" | "sessions") {
    setWorking(type);
    try {
      const response = await fetch(`/api/account/${type}`, { method: type === "export" ? "GET" : "DELETE" });
      if (!response.ok) {
        toast.error((await readError(response)).message);
        return;
      }
      if (type === "sessions") {
        toast.success("Other sessions signed out.");
        router.refresh();
      } else {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = "resumepilot-data.json";
        link.click();
        toast.success("Data export ready.");
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      toast.error("The request could not be completed. Try again.");
    } finally {
      setWorking(null);
    }
  }

  return <div className="space-y-6">
    {!account.verified && <VerifyEmailBanner />}
    <section className="grid gap-5 sm:grid-cols-2">
      <ChangeForm key={account.displayName} mode="name" value={account.displayName} />
      <ChangeForm key={account.email} mode="email" value={account.email} />
      <ChangeForm mode="password" />
    </section>
    <section aria-labelledby="active-sessions">
      <h2 id="active-sessions" className="text-lg font-semibold">Active sessions</h2>
      {!account.sessions.length && <p className="my-3 text-ink-muted">No active sessions are listed. Refresh this page to check again.</p>}
      {account.sessions.length > 0 && <ul className="my-3 space-y-2">
        {account.sessions.map((session, index) => <li key={`${session.createdAt}-${index}`} className="rounded-lg border border-border p-3 text-sm">
          <p className="font-semibold">{session.current ? "This session" : "Other session"}</p>
          <p>Started <time dateTime={session.createdAt}>{date.format(new Date(session.createdAt))} UTC</time></p>
          <p>Expires <time dateTime={session.expiresAt}>{date.format(new Date(session.expiresAt))} UTC</time></p>
        </li>)}
      </ul>}
      <Button variant="secondary" disabled={Boolean(working) || !account.sessions.some((session) => !session.current)}
        loading={working === "sessions"} onClick={() => void action("sessions")}>Sign out other sessions</Button>
    </section>
    <section aria-labelledby="account-data">
      <h2 id="account-data" className="mb-3 text-lg font-semibold">Account data</h2>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" disabled={Boolean(working)} loading={working === "export"} onClick={() => void action("export")}>Export my data</Button>
        <Button variant="danger" onClick={() => setConfirm(true)}>Delete my account</Button>
      </div>
    </section>
    <Dialog open={confirm} onOpenChange={setConfirm} title="Delete my account"
      description="This permanently deletes your profile, resumes, reports, applications and sessions.">
      {confirm && <ChangeForm mode="remove" />}
    </Dialog>
  </div>;
}
