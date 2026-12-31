"use client";

import { useState } from "react";
import { useFormValidation } from "../../components/ui/use-form-validation";
import type { FormEvent } from "react";
import { buttonClass, FieldError, fieldFeedback, inputClass, linkClass } from "../../components/form-feedback";
import { JobEvidence, JobIntake, reviewLabels, type JobDraft, type ReviewedRequirements } from "./job-intake";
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
  importedFromUrl?: true;
  originalUrl?: string | null;
  requirements?: ReviewedRequirements | null;
};
export type CampusFields = {
  workMode: string | null; employmentType: string | null; applicationUrl: string | null;
  postingDate: string | null; closingDate: string | null;
};
const campusInputs = [
  ["workMode", "Work mode", "text"],
  ["employmentType", "Employment type", "text"],
  ["applicationUrl", "Application URL", "url"],
  ["postingDate", "Posting date", "date"],
  ["closingDate", "Closing date (UTC)", "date"],
] as const;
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

export function JobForm({ job, draftFields, campus, saving, error, onSave, onClose }: {
  job?: Job;
  draftFields?: JobFields;
  campus?: Partial<CampusFields>;
  saving: boolean;
  error: FormError | null;
  onSave: (fields: JobFields & Partial<CampusFields>) => Promise<void>;
  onClose: () => void;
}) {
  const fields = job ?? draftFields;
  const [values, setValues] = useState<FormValues>({
    title: fields?.title ?? "",
    description: fields?.description ?? "",
    company: fields?.company ?? "",
    location: fields?.location ?? "",
    requiredSkills: fields?.requiredSkills.join("\n") ?? "",
    preferredSkills: fields?.preferredSkills.join("\n") ?? "",
    minimumExperienceYears: fields?.minimumExperienceYears?.toString() ?? "",
    experienceNote: fields?.experienceNote ?? "",
  });
  const [details, setDetails] = useState(() =>
    Object.fromEntries(campusInputs.map(([key, , type]) => [key, type === "date" ? campus?.[key]?.slice(0, 10) ?? "" : campus?.[key] ?? ""])),
  );

  const [originalUrl, setOriginalUrl] = useState(fields?.originalUrl ?? "");
  const [requirements, setRequirements] = useState<ReviewedRequirements>(fields?.requirements ??
    { education: "", responsibilities: "", industry: "", keywords: "", experience: "" });
  const [draft, setDraft] = useState<JobDraft | null>(null);
  const [processing, setProcessing] = useState(false);

  function applyDraft(result: JobDraft) {
    setDraft(result);
    setValues((current) => ({
      ...current,
      title: result.title || current.title,
      requiredSkills: result.requiredSkills.length ? result.requiredSkills.join("\n") : current.requiredSkills,
      preferredSkills: result.preferredSkills.length ? result.preferredSkills.join("\n") : current.preferredSkills,
      minimumExperienceYears: result.minimumExperienceYears === null ? current.minimumExperienceYears : String(result.minimumExperienceYears),
      experienceNote: result.experienceNote || current.experienceNote,
    }));
    setRequirements((current) => ({
      experience: result.requirements.experience || current.experience,
      education: result.requirements.education || current.education,
      responsibilities: result.requirements.responsibilities || current.responsibilities,
      industry: result.requirements.industry || current.industry,
      keywords: result.requirements.keywords || current.keywords,
    }));
  }

  const validation = useFormValidation(error?.fields, saving);
  const fieldErrors = { message: "", fields: validation.fields };

  function change(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (processing || !validation.validate(event.currentTarget)) return;
    validation.resetServerErrors();
    const split = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    void onSave({
      ...values,
      ...(!campus && { requirements, ...(fields?.importedFromUrl && { importedFromUrl: true }), originalUrl: originalUrl.trim() || null }),
      ...(campus && Object.fromEntries(campusInputs.map(([key]) => [key, details[key] || null]))),
      company: values.company || null,
      location: values.location || null,
      requiredSkills: split(values.requiredSkills),
      preferredSkills: split(values.preferredSkills),
      minimumExperienceYears: values.minimumExperienceYears === "" ? null : Number(values.minimumExperienceYears),
      experienceNote: values.experienceNote || null,
    });
  }

  return (
    <form {...validation.formProps} onSubmit={submit} aria-busy={saving || processing} className="mt-6">
      {!campus && <label className="mb-3 block">Original job link (optional)
        <input name="originalUrl" type="url" maxLength={2048} className={inputClass}
          value={originalUrl} onChange={(event) => setOriginalUrl(event.target.value)} />
      </label>}
      <h2 className="text-xl font-semibold">{job ? "Edit saved job" : draftFields ? "Review imported job" : "Paste a job description"}</h2>
      <fieldset disabled={saving} className="mt-4 grid gap-5 md:grid-cols-2">
        <div>
          <label htmlFor="description" className="font-medium">Original job description</label>
          <textarea id="description" className={`${inputClass} min-h-64 md:min-h-96`} required maxLength={fields?.importedFromUrl ? 600 : 20_000}
            readOnly={processing} value={values.description} onChange={(event) => { change("description", event.target.value); setDraft(null); }}
            {...fieldFeedback("description", fieldErrors)} />
          <FieldError name="description" error={fieldErrors.fields.description} />
          {!campus && !fields?.importedFromUrl && <JobIntake description={values.description} onBusyChange={setProcessing} onAnalysis={applyDraft}
            onDocument={(text) => { change("description", text); setDraft(null); }} />}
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
                {...fieldFeedback(field, fieldErrors)} />
              <FieldError name={field} error={fieldErrors.fields[field]} />
              {field === "title" && <JobEvidence draft={draft} field={field} />}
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
                {...fieldFeedback(field, fieldErrors, `${field}-hint`)} />
              <p id={`${field}-hint`} className="mt-1 text-sm text-ink-muted">One skill per line.</p>
              <JobEvidence draft={draft} field={field} />
              <FieldError name={field} error={fieldErrors.fields[field]} />
            </div>
          ))}
          <div>
            <label htmlFor="minimumExperienceYears" className="font-medium">Minimum experience (years)</label>
            <input id="minimumExperienceYears" className={inputClass} type="number" inputMode="decimal" min={0} max={50} step="any"
              value={values.minimumExperienceYears} onChange={(event) => change("minimumExperienceYears", event.target.value)}
              {...fieldFeedback("minimumExperienceYears", fieldErrors, "experience-hint")} />
            <p id="experience-hint" className="mt-1 text-sm text-ink-muted">Leave blank if unspecified. Enter 0 for an explicit entry-level requirement.</p>
            <FieldError name="minimumExperienceYears" error={fieldErrors.fields.minimumExperienceYears} />
            {draft?.minimumExperienceYears === null && draft.requirements.experience &&
              <p className="mt-1 text-sm text-warning">Review the experience wording. No minimum was inferred.</p>}

          </div>
          <div>
            <label htmlFor="experienceNote" className="font-medium">Experience requirement notes (optional)</label>
            <input id="experienceNote" className={inputClass} maxLength={240}
              value={values.experienceNote} onChange={(event) => change("experienceNote", event.target.value)}
              {...fieldFeedback("experienceNote", fieldErrors)} />
            <FieldError name="experienceNote" error={fieldErrors.fields.experienceNote} />
          </div>
        </div>
        {!campus && <details className="rounded-lg border border-border p-3 md:col-span-2" open={draft ? true : undefined}>
          <summary className="cursor-pointer font-semibold">Additional reviewed requirements</summary>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {(Object.keys(reviewLabels) as Array<keyof ReviewedRequirements>).map((field) => <div key={field}>
              <label htmlFor={`reviewed-${field}`} className="font-medium">{reviewLabels[field]}</label>
              <textarea id={`reviewed-${field}`} rows={3} className={inputClass} maxLength={2000}
                value={requirements[field]} onChange={(event) => setRequirements({ ...requirements, [field]: event.target.value })} />
              <JobEvidence draft={draft} field={field} />
            </div>)}
          </div>
        </details>}
        {campus && <div className="space-y-3 md:col-span-2">
          {campusInputs.map(([key, label, type]) => <div key={key}>
            <label htmlFor={key} className="font-medium">{label}</label>
            <input id={key} type={type} inputMode={type === "url" ? "url" : undefined} className={inputClass} value={details[key]}
              maxLength={key === "applicationUrl" ? 2048 : 80}
              onChange={(event) => setDetails({ ...details, [key]: event.target.value })}
              {...fieldFeedback(key, fieldErrors)} />
            <FieldError name={key} error={fieldErrors.fields[key]} />
            {key === "applicationUrl" && <p className="text-sm text-ink-muted">Add the application page students should use for this campus listing.</p>}
          </div>)}
        </div>}
      </fieldset>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-danger">{error.message}</p>}
      <div className="mt-4 flex gap-4">
        <button type="submit" disabled={saving || processing} className={buttonClass}>{saving ? "Saving…" : "Save job description"}</button>
        <button type="button" disabled={saving || processing} className={linkClass} onClick={onClose}>Close editor</button>
      </div>
    </form>
  );
}
