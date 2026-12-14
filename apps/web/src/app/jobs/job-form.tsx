"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, FieldError, fieldFeedback, inputClass, linkClass } from "../../components/form-feedback";
import type { FormError } from "../../components/form-feedback";

export type JobFields = {
  title: string;
  description: string;
  company: string | null;
  location: string | null;
  requiredSkills: string[];
  preferredSkills: string[];
  minimumExperienceYears: number | null;
  experienceNote: string | null;
};
export type Job = JobFields & { id: string; updatedAt: string; practice?: boolean };
export type JobListing = Pick<Job, "id" | "title" | "company" | "location" | "minimumExperienceYears" | "practice">;

export function experienceLabel(years: number | null) {
  if (years === null) return "Experience minimum unspecified";
  if (years === 0) return "0 years required · Entry level";
  return `${years} ${years === 1 ? "year" : "years"} minimum`;
}

type FormValues = {
  title: string;
  description: string;
  company: string;
  location: string;
  requiredSkills: string;
  preferredSkills: string;
  minimumExperienceYears: string;
  experienceNote: string;
};

export function JobForm({ job, saving, error, onSave, onClose }: {
  job?: Job;
  saving: boolean;
  error: FormError | null;
  onSave: (fields: JobFields) => Promise<void>;
  onClose: () => void;
}) {
  const [values, setValues] = useState<FormValues>({
    title: job?.title ?? "",
    description: job?.description ?? "",
    company: job?.company ?? "",
    location: job?.location ?? "",
    requiredSkills: job?.requiredSkills.join("\n") ?? "",
    preferredSkills: job?.preferredSkills.join("\n") ?? "",
    minimumExperienceYears: job?.minimumExperienceYears?.toString() ?? "",
    experienceNote: job?.experienceNote ?? "",
  });
  function change(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const split = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    void onSave({
      ...values,
      company: values.company || null,
      location: values.location || null,
      requiredSkills: split(values.requiredSkills),
      preferredSkills: split(values.preferredSkills),
      minimumExperienceYears: values.minimumExperienceYears === "" ? null : Number(values.minimumExperienceYears),
      experienceNote: values.experienceNote || null,
    });
  }

  return (
    <form onSubmit={submit} aria-busy={saving} className="mt-6">
      <h2 className="text-xl font-semibold">{job ? "Edit saved job" : "Paste a job description"}</h2>
      <fieldset disabled={saving} className="mt-4 grid gap-5 md:grid-cols-2">
        <div>
          <label htmlFor="description" className="font-medium">Original job description</label>
          <textarea id="description" className={`${inputClass} min-h-64 md:min-h-96`} required maxLength={20_000}
            value={values.description} onChange={(event) => change("description", event.target.value)}
            {...fieldFeedback("description", error)} />
          <FieldError name="description" error={error?.fields?.description} />
        </div>
        <div className="space-y-4">
          {([
            ["title", "Job title"],
            ["company", "Company (optional)"],
            ["location", "Location (optional)"],
          ] as const).map(([field, label]) => (
            <div key={field}>
              <label htmlFor={field} className="font-medium">{label}</label>
              <input id={field} className={inputClass} required={field === "title"} maxLength={120}
                value={values[field]} onChange={(event) => change(field, event.target.value)}
                {...fieldFeedback(field, error)} />
              <FieldError name={field} error={error?.fields?.[field]} />
            </div>
          ))}
          {([
            ["requiredSkills", "Required skills"],
            ["preferredSkills", "Preferred skills"],
          ] as const).map(([field, label]) => (
            <div key={field}>
              <label htmlFor={field} className="font-medium">{label}</label>
              <textarea id={field} rows={3} className={inputClass}
                value={values[field]} onChange={(event) => change(field, event.target.value)}
                {...fieldFeedback(field, error, `${field}-hint`)} />
              <p id={`${field}-hint`} className="mt-1 text-sm text-slate-600">One skill per line.</p>
              <FieldError name={field} error={error?.fields?.[field]} />
            </div>
          ))}
          <div>
            <label htmlFor="minimumExperienceYears" className="font-medium">Minimum experience (years)</label>
            <input id="minimumExperienceYears" className={inputClass} type="number" min={0} max={50} step="any"
              value={values.minimumExperienceYears} onChange={(event) => change("minimumExperienceYears", event.target.value)}
              {...fieldFeedback("minimumExperienceYears", error, "experience-hint")} />
            <p id="experience-hint" className="mt-1 text-sm text-slate-600">Leave blank if unspecified. Enter 0 for an explicit entry-level requirement.</p>
            <FieldError name="minimumExperienceYears" error={error?.fields?.minimumExperienceYears} />
          </div>
          <div>
            <label htmlFor="experienceNote" className="font-medium">Experience requirement notes (optional)</label>
            <input id="experienceNote" className={inputClass} maxLength={240}
              value={values.experienceNote} onChange={(event) => change("experienceNote", event.target.value)}
              {...fieldFeedback("experienceNote", error)} />
            <FieldError name="experienceNote" error={error?.fields?.experienceNote} />
          </div>
        </div>
      </fieldset>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-red-800">{error.message}</p>}
      <div className="mt-4 flex gap-4">
        <button type="submit" disabled={saving} className={buttonClass}>{saving ? "Saving…" : "Save job description"}</button>
        <button type="button" disabled={saving} className={linkClass} onClick={onClose}>Close editor</button>
      </div>
    </form>
  );
}
