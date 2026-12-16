"use client";

import { toast } from "sonner";

import { expireSession } from "../../lib/session-feedback";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFormValidation } from "../../components/ui/use-form-validation";
import type { FormEvent } from "react";
import { buttonClass, FieldError, fieldFeedback, inputClass, readError } from "../../components/form-feedback";
import type { FormError } from "../../components/form-feedback";

const experienceLabels = { student: "Student", fresher: "Fresher", early_career: "Early career" };
type ExperienceLevel = keyof typeof experienceLabels;

const preferenceFields = [
  ["preferredLocations", "Preferred locations"],
  ["preferredWorkModes", "Preferred work modes"],
  ["preferredEmploymentTypes", "Preferred employment types"],
] as const;

export type CareerProfile = {
  displayName: string;
  targetRoles: string[];
  preferredLocations: string[];
  preferredWorkModes: string[];
  preferredEmploymentTypes: string[];
  experience: ExperienceLevel | null;
};

export function ProfileForm({ profile }: { profile: CareerProfile }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [targetRoles, setTargetRoles] = useState(profile.targetRoles.join("\n"));
  const [preferences, setPreferences] = useState(() => Object.fromEntries(
    preferenceFields.map(([key]) => [key, profile[key].join("\n")]),
  ));
  const [experience, setExperience] = useState(profile.experience ?? "");
  const [pending, setPending] = useState<"save" | "logout" | null>(null);
  const [error, setError] = useState<FormError | null>(null);
  const [saved, setSaved] = useState(false);

  const validation = useFormValidation(error?.fields, pending === "save");
  const fieldErrors = { message: "", fields: validation.fields };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validate(event.currentTarget)) return;
    validation.resetServerErrors();
    setPending("save");
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          targetRoles: targetRoles.split("\n").map((role) => role.trim()).filter(Boolean),
          experience: experience || null,
          ...Object.fromEntries(preferenceFields.map(([key]) => [key, preferences[key].split("\n").map((value) => value.trim()).filter(Boolean)])),
        }),
      });
      if (response.status === 401) {
        expireSession();
      } else if (!response.ok) {
        setError(await readError(response));
      } else {
        const updated: CareerProfile = await response.json();
        setDisplayName(updated.displayName);
        setTargetRoles(updated.targetRoles.join("\n"));
        setSaved(true);
        toast.success("Career profile updated.");
      }
    } catch {
      setError({ message: "The server could not be reached. Your edits are still in the form." });
    } finally {
      setPending(null);
    }
  }

  async function logout() {
    setPending("logout");
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setError(await readError(response));
        setPending(null);
        return;
      }
      router.replace("/login");
      router.refresh();
    } catch {
      setError({ message: "The server could not be reached. Try signing out again." });
      setPending(null);
    }
  }

  return (
    <>
      <form {...validation.formProps} onSubmit={save} aria-busy={pending === "save"}>
        <fieldset disabled={pending !== null} className="space-y-5">
          <div>
            <label htmlFor="displayName" className="font-medium">Display name</label>
            <input id="displayName" name="displayName" autoComplete="name" className={inputClass} required maxLength={80}
              value={displayName} onChange={(event) => { setSaved(false); setDisplayName(event.target.value); }}
              {...fieldFeedback("displayName", fieldErrors)} />
            <FieldError name="displayName" error={fieldErrors.fields.displayName} />
          </div>
          <div>
            <label htmlFor="targetRoles" className="font-medium">Target job roles</label>
            <textarea id="targetRoles" name="targetRoles" className={inputClass} rows={4} maxLength={1000}
              value={targetRoles} onChange={(event) => { setSaved(false); setTargetRoles(event.target.value); }}
              {...fieldFeedback("targetRoles", fieldErrors, "roles-hint")} />
            <p id="roles-hint" className="mt-1 text-sm text-ink-muted">Enter up to eight roles, one per line.</p>
            <FieldError name="targetRoles" error={fieldErrors.fields.targetRoles} />
          </div>
          <div>
            <label htmlFor="experience" className="font-medium">Experience level</label>
            <select id="experience" name="experience" className={inputClass} value={experience}
              onChange={(event) => { setSaved(false); setExperience(event.target.value as ExperienceLevel | ""); }}
              {...fieldFeedback("experience", fieldErrors)}>
              <option value="">Choose an experience level</option>
              {Object.entries(experienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <FieldError name="experience" error={fieldErrors.fields.experience} />
          </div>
          {preferenceFields.map(([key, label]) => (
            <div key={key}>
              <label htmlFor={key} className="font-medium">{label}</label>
              <textarea id={key} className={inputClass} rows={2} maxLength={648} value={preferences[key]}
                onChange={(event) => { setSaved(false); setPreferences({ ...preferences, [key]: event.target.value }); }}
                {...fieldFeedback(key, fieldErrors)} />
              <FieldError name={key} error={fieldErrors.fields[key]} />
            </div>
          ))}
          <p className="text-sm text-ink-muted">Enter up to eight preferences per field, one per line. These fill in your live recommendation filters.</p>
          <button className={buttonClass} type="submit">{pending === "save" ? "Saving…" : "Save profile"}</button>
        </fieldset>
      </form>
      {saved && <p role="status" className="mt-4 text-sm font-medium text-link">Profile saved.</p>}
      {error && <p role="alert" className="mt-4 text-sm font-medium text-danger">{error.message}</p>}
      <button type="button" onClick={logout} disabled={pending !== null}
        className="mt-8 font-semibold text-link underline underline-offset-4 disabled:opacity-60">
        {pending === "logout" ? "Signing out…" : "Sign out"}
      </button>
    </>
  );
}
