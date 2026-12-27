"use client";

import { ValueMeter } from "../../components/ui/value-meter";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { buttonClass, inputClass, linkClass } from "../../components/form-feedback";
import { careerRequest, evidenceLabels, statuses, type Data, type Evidence, type Goal, type MilestoneDraft, type Resource } from "./model";

type Selection = { question: string; resumeId?: string; comparisonId?: string; interviewId?: string };
type Preview = { context: { question: string; role: string; targetDate: string | null; weeklyMinutes: number; evidence: Evidence[] };
  preview: string; provider: Data["provider"] };
type Draft = { version: number; milestones: MilestoneDraft[] };

function Sources({ evidence, resourceIds, catalog }: { evidence: Evidence; resourceIds: string[]; catalog: Resource[] }) {
  const resources = catalog.filter(({ id }) => resourceIds.includes(id));
  return <div className="space-y-1 text-sm text-ink-muted wrap-anywhere">
    <p>{evidenceLabels[evidence.kind]} · {evidence.topic} · {evidence.source}</p>
    {resources.length > 0 && <ul className="list-disc ps-5">{resources.map(({ id, kind, title, publisher, url }) => (
      <li key={id}>{kind} · <a href={url} className={linkClass}>{title}</a> ({publisher})</li>
    ))}</ul>}
  </div>;
}

export function RoadmapPanel({ goal, data, onSave }: { goal: Goal; data: Data; onSave: (goal: Goal) => void }) {
  const [selection, setSelection] = useState<Selection>({ question: "" });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  function change<K extends keyof Selection>(key: K, value: Selection[K]) {
    setSelection({ ...selection, [key]: value });
    setPreview(null);
  }

  async function run(task: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(task);
    setError("");
    try { await action(); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not update the roadmap."); }
    finally { setBusy(""); }
  }

  function getPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run("preview", async () => {
      setPreview(await careerRequest<Preview>(`/${goal.id}/preview`, "POST", selection));
    });
  }

  function blankStep(): MilestoneDraft {
    return { title: "", task: "", minutes: Math.min(30, goal.weeklyMinutes),
      evidence: { kind: "role", topic: goal.role, source: "Candidate's career goal" }, resourceIds: [] };
  }

  function manual() {
    const steps = goal.milestones.filter(({ status }) => status !== "complete").map(({ title, task, evidence, resourceIds, minutes }) =>
      ({ title, task, evidence, resourceIds, minutes }));
    setDraft({ version: goal.version, milestones: steps.length ? steps : [blankStep()] });
    setError("");
  }

  function editStep(index: number, patch: Partial<MilestoneDraft>) {
    setDraft((current) => current && { ...current,
      milestones: current.milestones.map((item, position) => index === position ? { ...item, ...patch } : item) });
  }

  const total = draft?.milestones.reduce((sum, { minutes }) => sum + minutes, 0) ?? 0;
  const complete = goal.milestones.filter(({ status }) => status === "complete").length;
  return <div className="space-y-5">
    {error && <p role="alert" className="rounded-lg border border-danger p-3 text-danger">{error}</p>}
    <section aria-labelledby="career-roadmap" className="space-y-3 rounded-xl border border-border-strong bg-surface p-4">
      <h2 id="career-roadmap" className="text-xl font-semibold">Learning roadmap</h2>
      <p>{complete} of {goal.milestones.length} milestones complete</p>
      <ValueMeter label="Milestones complete" value={complete} maximum={goal.milestones.length} />
      {!goal.archivedAt && <button className={buttonClass} type="button" disabled={Boolean(busy)} onClick={manual}>
        {goal.milestones.length ? "Edit unfinished milestones" : "Start a manual plan"}
      </button>}
      {goal.milestones.length === 0 && <p>Your reviewed milestones will appear here after you save a plan.</p>}
      <ol className="ms-3 space-y-3 border-s border-border-strong ps-5">
        {goal.milestones.map((item, index) => <li key={item.id} className="relative space-y-2 rounded-ui-panel border border-border bg-surface-muted p-3 wrap-anywhere">
          <span aria-hidden="true" className="absolute -start-8 top-3 grid size-6 place-items-center rounded-full border border-border-strong bg-surface text-xs font-semibold text-link">{index + 1}</span>
          <h3 className="font-semibold">{item.title}</h3>
          <p>{item.task}</p>
          <p className="text-sm">{item.minutes} minutes</p>
          <Sources {...item} catalog={data.catalog} />
          <div>
            <label className="font-medium" htmlFor={`milestone-${item.id}`}>Milestone status</label>
            <select id={`milestone-${item.id}`} className={inputClass} value={item.status} disabled={Boolean(busy) || Boolean(goal.archivedAt)}
              onChange={(event) => {
                const status = event.target.value;
                void run("progress", async () => {
                  const updated = await careerRequest<Goal>(`/${goal.id}`, "PATCH", {
                    action: "milestone", version: goal.version, milestoneId: item.id, status,
                  });
                  onSave(updated);
                  toast.success("Milestone progress saved.");
                });
              }}>
              {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </li>)}
      </ol>
    </section>

    {!goal.archivedAt && <section aria-labelledby="career-question-heading" className="space-y-4 rounded-xl border border-border-strong bg-surface p-4">
      <h2 id="career-question-heading" className="text-xl font-semibold">Ask the Career Assistant</h2>
      {data.provider === "disabled" && <p>AI guidance is unavailable. You can still edit goals and create, edit, or track a manual plan.</p>}
      <form onSubmit={getPreview}>
        <fieldset disabled={Boolean(busy) || data.provider === "disabled"} className="space-y-3">
          <label htmlFor="career-question" className="font-medium">Career question</label>
          <textarea id="career-question" className={inputClass} required maxLength={600} rows={3} value={selection.question}
            onChange={(event) => change("question", event.target.value)} aria-describedby="career-question-hint" />
          <p id="career-question-hint" className="text-sm text-ink-muted">Ask about a role transition, skill development, or career growth. Leave out personal and confidential details.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="font-medium" htmlFor="career-resume">Reviewed resume skills (optional)</label>
              <select id="career-resume" className={inputClass} value={selection.resumeId ?? ""} onChange={(event) => change("resumeId", event.target.value || undefined)}>
                <option value="">No resume skills</option>
                {data.resumes.map(({ id, fileName }) => <option key={id} value={id}>{fileName}</option>)}
              </select>
            </div>
            <div>
              <label className="font-medium" htmlFor="career-comparison">Saved job comparison (optional)</label>
              <select id="career-comparison" className={inputClass} value={selection.comparisonId ?? ""} onChange={(event) => change("comparisonId", event.target.value || undefined)}>
                <option value="">No comparison</option>
                {data.comparisons.map(({ id, jobTitle, createdAt }) => <option key={id} value={id}>{jobTitle} · {createdAt.slice(0, 10)}</option>)}
              </select>
            </div>
            <div>
              <label className="font-medium" htmlFor="career-interview">Interview feedback (optional)</label>
              <select id="career-interview" className={inputClass} value={selection.interviewId ?? ""} onChange={(event) => change("interviewId", event.target.value || undefined)}>
                <option value="">No interview feedback</option>
                {data.interviews.map(({ id, role, createdAt }) => <option key={id} value={id}>{role} · {createdAt.slice(0, 10)}</option>)}
              </select>
            </div>
          </div>
          <button type="submit" className={buttonClass}>{busy === "preview" ? "Preparing preview…" : "Preview context"}</button>
        </fieldset>
      </form>
      {preview && <section aria-labelledby="career-context-heading" className="space-y-2 rounded-lg border border-border p-3 wrap-anywhere">
        <h3 id="career-context-heading" className="font-semibold">Context preview</h3>
        <p>{preview.provider === "gemini" ? "Generate plan sends the fields below to Gemini." :
          preview.provider === "fake" ? "Test mode" : "AI guidance is currently unavailable."}</p>
        <p>{preview.context.role} · {preview.context.weeklyMinutes} minutes per week{preview.context.targetDate && ` · Target ${preview.context.targetDate}`}</p>
        <p>{preview.context.question}</p>
        <ul className="list-disc ps-5">{preview.context.evidence.map((entry, index) =>
          <li key={index}><Sources evidence={entry} resourceIds={[]} catalog={[]} /></li>)}</ul>
        <button className={buttonClass} type="button" disabled={Boolean(busy) || preview.provider === "disabled"}
          onClick={() => void run("generate", async () => {
            setDraft(await careerRequest<Draft>(`/${goal.id}/generate`, "POST", {
              ...selection, preview: preview.preview, provider: preview.provider,
            }));
          })}>{busy === "generate" ? "Generating plan…" : "Generate plan"}</button>
      </section>}
    </section>}

    {draft && !goal.archivedAt && <section aria-labelledby="career-draft-heading" className="space-y-3 rounded-xl border border-border-strong bg-surface p-4">
      <h2 id="career-draft-heading" className="text-xl font-semibold">Review plan draft</h2>
      <p className="text-sm text-ink-muted">{data.provider === "gemini" ? "AI-written from your selected context. Use this plan as guidance." : "Test mode"}</p>
      <p>Review the suggested priorities and edit the tasks before saving. Completed milestones stay in your roadmap.</p>
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        void run("save", async () => {
          onSave(await careerRequest<Goal>(`/${goal.id}/plan`, "POST", draft));
          setDraft(null);
          setPreview(null);
          toast.success("Learning plan saved.");
        });
      }}>
        {draft.milestones.map((item, index) => <fieldset key={index} disabled={Boolean(busy)} className="space-y-2 rounded-lg border border-border p-3">
          <legend className="font-medium">Priority {index + 1}</legend>
          <label className="block font-medium" htmlFor={`draft-title-${index}`}>Milestone title</label>
          <input className={inputClass} id={`draft-title-${index}`} required maxLength={160} value={item.title} onChange={(event) => editStep(index, { title: event.target.value })} />
          <label className="block font-medium" htmlFor={`draft-task-${index}`}>Practice task</label>
          <textarea className={inputClass} id={`draft-task-${index}`} required maxLength={450} value={item.task} onChange={(event) => editStep(index, { task: event.target.value })} />
          <label className="block font-medium" htmlFor={`draft-minutes-${index}`}>Estimated minutes</label>
          <input className={inputClass} id={`draft-minutes-${index}`} required type="number" min={5} max={goal.weeklyMinutes} value={item.minutes || ""} onChange={(event) => editStep(index, { minutes: Number(event.target.value) })} />
          <Sources {...item} catalog={data.catalog} />
          {draft.milestones.length > 1 && <button type="button" className={linkClass} onClick={() => setDraft({
            ...draft, milestones: draft.milestones.filter((_, position) => position !== index),
          })}>Remove priority {index + 1}</button>}
        </fieldset>)}
        {draft.milestones.length < 3 && <button className={linkClass} type="button" disabled={Boolean(busy)}
          onClick={() => setDraft({ ...draft, milestones: [...draft.milestones, blankStep()] })}>Add milestone</button>}
        <p aria-live="polite">{total} of {goal.weeklyMinutes} weekly minutes planned.</p>
        <div className="flex flex-wrap gap-3">
          <button className={buttonClass} type="submit" disabled={Boolean(busy) || total > goal.weeklyMinutes}>{busy === "save" ? "Saving plan…" : "Save plan"}</button>
          <button className={linkClass} type="button" disabled={Boolean(busy)} onClick={() => setDraft(null)}>Discard draft</button>
        </div>
      </form>
    </section>}
    <section aria-labelledby="career-salary-heading" className="rounded-xl border border-border-strong bg-surface p-4">
      <h2 id="career-salary-heading" className="text-xl font-semibold">Salary insights</h2>
      <p>{data.salary.message}</p>
    </section>
  </div>;
}
