"use client";

import { toast } from "sonner";

import { expireSession } from "../../lib/session-feedback";

import { useState } from "react";
import { useFormValidation } from "../../components/ui/use-form-validation";
import type { FormEvent } from "react";
import { FieldError, fieldFeedback, buttonClass, inputClass, linkClass } from "../../components/form-feedback";

export type CoachProject = { id: string; name: string; details: string | null };
const fields = [
  ["title", "Project title", 120],
  ["problem", "Problem solved", 140],
  ["tools", "Tools used", 120],
  ["contribution", "Your personal contribution", 160],
  ["result", "Result you can verify", 150],
  ["measurement", "Measured result (optional)", 120],
] as const;
const factLabels = Object.fromEntries(fields.map(([key, label]) => [key, label]));
type Draft = { text: string; facts: Array<{ key: string; value: string }> };

export function ProjectCoach({ project, resumeId, provider, saving, onSave, onClose }: {
  project: CoachProject | null;
  resumeId: string;
  provider: "fake" | "gemini" | "disabled";
  saving: boolean;
  onSave: (projectId: string | undefined, title: string, text: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [target, setTarget] = useState(project?.id);
  const [values, setValues] = useState({
    title: project?.name ?? "", problem: "", tools: "", contribution: "", result: "", measurement: "",
  });
  const [mode, setMode] = useState<"individual" | "team">("individual");
  const [teamWork, setTeamWork] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [generatedTitle, setGeneratedTitle] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = saving || generating;
  const validation = useFormValidation();
  const fieldErrors = { message: "", fields: validation.fields };

  function changeFacts() {
    setConfirmed(false);
    setDrafts([]);
    setError("");
    setNotice("");
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || provider === "disabled" || busy || !validation.validate(event.currentTarget)) return;
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/resumes/${resumeId}/analysis/project-coach`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values, measurement: values.measurement.trim() || undefined,
          projectId: target, provider, confirmed, mode,
          teamWork: mode === "team" ? teamWork : undefined,
        }),
      });
      if (response.status === 401) expireSession();
      else if (!response.ok) {
        const failure = await response.json().catch(() => null);
        setError(typeof failure?.message === "string" ? failure.message : "Drafts could not be generated. Try again.");
      } else {
        const output: { bullets: Draft[] } = await response.json();
        setGeneratedTitle(values.title.trim());
        setDrafts(output.bullets);
      }
    } catch {
      setError("Drafts could not be generated. Try again. Your details are still in the form.");
    } finally {
      setGenerating(false);
    }
  }

  async function save(text: string) {
    setNotice("");
    const id = await onSave(target, generatedTitle, text.trim());
    if (id) {
      setTarget(id);
      setNotice("Candidate-approved bullet saved.");
      toast.success("Project bullet added.");
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text.trim());
      toast.success("Bullet copied.");
    } catch {
      toast.error("Clipboard is unavailable. Select the draft text to copy it.");
    }
  }

  return (
    <section aria-label="Project Coach" className="mt-4 space-y-4 rounded-lg border border-border-strong p-4">
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-semibold">Fresher Project Coach</h4>
        <button type="button" onClick={onClose} disabled={busy} className={linkClass}>Close Project Coach</button>
      </div>
      {project && <p className="text-sm">Review the prefilled title. {project.details && `Saved project context: ${project.details}`}</p>}
      <form {...validation.formProps} onSubmit={generate}>
        <fieldset disabled={busy} className="space-y-3">
          {fields.map(([key, label, limit]) => (
            <div key={key}>
              <label className="text-sm font-medium" htmlFor={`coach-${key}`}>{label}</label>
              <textarea className={inputClass} id={`coach-${key}`} rows={key === "title" ? 1 : 2}
                value={values[key]} maxLength={limit} required={key !== "measurement"} {...fieldFeedback(`coach-${key}`, fieldErrors)}
                onChange={(event) => { changeFacts(); setValues({ ...values, [key]: event.target.value }); }} />
              <FieldError name={`coach-${key}`} error={validation.fields[`coach-${key}`]} />
            </div>
          ))}
          <div>
            <label className="text-sm font-medium" htmlFor="coach-mode">Project type</label>
            <select className={inputClass} id="coach-mode" value={mode}
              onChange={(event) => { changeFacts(); setMode(event.target.value === "team" ? "team" : "individual"); }}>
              <option value="individual">Individual project</option>
              <option value="team">Team project</option>
            </select>
          </div>
          {mode === "team" && (
            <div>
              <label className="text-sm font-medium" htmlFor="coach-team">What the team did</label>
              <textarea className={inputClass} id="coach-team" required maxLength={160} value={teamWork} {...fieldFeedback("coach-team", fieldErrors)}
                onChange={(event) => { changeFacts(); setTeamWork(event.target.value); }} />
              <FieldError name="coach-team" error={validation.fields["coach-team"]} />
            </div>
          )}
          <p className="text-sm text-ink-muted">
            {provider === "gemini"
              ? "Generate Bullets sends the confirmed drafting fields to Google Gemini. Keep personal contact details out of these fields."
              : provider === "fake" ? "The demo provider drafts locally." : "Project drafting is unavailable."}
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input className="mt-1" type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            I reviewed these facts and can verify the results and my own contribution.
          </label>
          <button className={buttonClass} type="submit" disabled={!confirmed || provider === "disabled"}>
            {generating ? "Generating…" : "Generate Bullets"}
          </button>
        </fieldset>
      </form>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {drafts.length > 0 && (
        <div className="space-y-3">
          <h5 className="font-semibold">Review draft wording</h5>
          <p className="text-sm">Keep only claims you can verify before saving a bullet.</p>
          {drafts.map((draft, index) => (
            <div className="space-y-2 rounded-lg border border-border p-3" key={index}>
              <label htmlFor={`coach-draft-${index}`} className="text-sm font-medium">Draft bullet {index + 1}</label>
              <textarea id={`coach-draft-${index}`} className={inputClass} rows={3} maxLength={350} disabled={busy}
                value={draft.text} onChange={(event) => setDrafts((current) => current.map((entry, position) =>
                  position === index ? { ...entry, text: event.target.value } : entry,
                ))} />
              <p className="text-sm font-medium">Supporting facts</p>
              <ul className="list-disc pl-5 text-sm">
                {draft.facts.map(({ key, value }) => <li key={key}>{factLabels[key]}: {value}</li>)}
              </ul>
              <div className="flex gap-3">
                <button className={linkClass} type="button" disabled={!draft.text.trim() || busy}
                  onClick={() => void copy(draft.text)}>Copy bullet</button>
                <button className={buttonClass} type="button" disabled={!draft.text.trim() || busy}
                  onClick={() => void save(draft.text)}>{saving ? "Saving…" : "Save approved bullet"}</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {notice && <p role="status" className="text-sm font-medium text-link">{notice}</p>}
    </section>
  );
}
