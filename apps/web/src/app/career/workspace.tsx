"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { buttonClass, inputClass } from "../../components/form-feedback";
import type { CampusJobOption, JobOption } from "../compare/comparison-form";
import { careerRequest, type Data, type Goal } from "./model";
import { RoadmapPanel } from "./roadmap-panel";

import { RoleExploration } from "./role-exploration";

type JobLists = { jobs: JobOption[]; samples: JobOption[]; live: CampusJobOption[] };
function GoalForm({ goal, roles, jobs, samples, live, onSave }: JobLists & {
  goal?: Goal; roles: string[]; onSave: (goal: Goal) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = goal?.id ?? "new";
  const currentJob = goal?.job && `${goal.job.jobSource}:${goal.job.jobId}`;
  const exists = goal?.job && [...jobs, ...samples, ...live].some((item) => item.id === goal.job?.jobId);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const [jobSource, jobId] = String(fields.get("job")).split(":");
    setError("");
    setBusy(true);
    try {
      const input = { role: fields.get("role"), targetDate: fields.get("date") || null,
        weeklyMinutes: Number(fields.get("minutes")), job: jobId ? { jobSource, jobId } : null };
      const saved = goal ? await careerRequest<Goal>(`/${goal.id}`, "PATCH", { ...input, action: "edit", version: goal.version })
        : await careerRequest<Goal>("", "POST", input);
      onSave(saved);
      if (!goal) form.reset();
      toast.success(goal ? "Goal updated." : "Goal created.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save the goal.");
    } finally { setBusy(false); }
  }
  return <form onSubmit={submit} aria-busy={busy}>
    <fieldset disabled={busy} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="font-medium" htmlFor={`career-role-${id}`}>Target role</label>
          <input id={`career-role-${id}`} name="role" className={inputClass} required maxLength={120}
            defaultValue={goal?.role ?? ""} list={roles.length ? `career-roles-${id}` : undefined} />
          {roles.length > 0 && <datalist id={`career-roles-${id}`}>{roles.map((role) => <option key={role} value={role} />)}</datalist>}
        </div>
        <div>
          <label className="font-medium" htmlFor={`career-job-${id}`}>Linked job (optional)</label>
          <select id={`career-job-${id}`} name="job" className={inputClass} defaultValue={currentJob ?? ""}>
            <option value="">No linked job</option>
            {currentJob && !exists && <option value={currentJob}>{goal?.job?.title} (previously linked)</option>}
            {([["private", "Saved jobs", jobs], ["sample", "Practice jobs", samples], ["campus", "Live jobs", live]] as const)
              .map(([source, label, options]) => options.length > 0 && <optgroup key={source} label={label}>
                {options.map(({ id, title }) => <option value={`${source}:${id}`} key={id}>{title}</option>)}
              </optgroup>)}
          </select>
        </div>
        <div>
          <label className="font-medium" htmlFor={`career-date-${id}`}>Target date (optional)</label>
          <input id={`career-date-${id}`} name="date" className={`${inputClass} min-w-0`} type="date" defaultValue={goal?.targetDate ?? ""} />
        </div>
        <div>
          <label className="font-medium" htmlFor={`career-minutes-${id}`}>Study minutes per week</label>
          <input id={`career-minutes-${id}`} name="minutes" className={inputClass} type="number" min={15} max={2400} required defaultValue={goal?.weeklyMinutes ?? 120} />
        </div>
      </div>
      <button className={buttonClass} type="submit">{busy ? "Saving…" : goal ? "Save goal changes" : "Create goal"}</button>
      {error && <p role="alert" className="text-danger">{error}</p>}
    </fieldset>
  </form>;
}

export function CareerWorkspace(lists: JobLists) {
  const [data, setData] = useState<Data | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    careerRequest<Data>("", "GET", undefined, controller.signal).then((value) => {
      setData(value);
      setSelected((previous) => previous || value.goals.find(({ archivedAt }) => !archivedAt)?.id || value.goals[0]?.id || "");
    }).catch((error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [retry]);

  function store(goal: Goal) {
    setData((current) => current ? { ...current, goals: [goal, ...current.goals.filter(({ id }) => id !== goal.id)] } : null);
    setSelected(goal.id);
    setCreating(false);
  }

  const goal = data?.goals.find(({ id }) => id === selected);
  async function archive(goal: Goal) {
    setBusy(true);
    setError("");
    try {
      store(await careerRequest<Goal>(`/${goal.id}`, "PATCH", { action: "archive", archived: !goal.archivedAt, version: goal.version }));
      toast.success(goal.archivedAt ? "Goal restored." : "Goal archived.");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not change the goal."); }
    finally { setBusy(false); }
  }

  if (!data) return error
    ? <div role="alert"><p>{error}</p><button className={buttonClass} type="button" onClick={() => { setError(""); setRetry(retry + 1); }}>Retry</button></div>
    : <p role="status">Loading career goals…</p>;
  return <div className="space-y-5">
    <section className="space-y-3 rounded-xl border border-border-strong bg-surface p-4">
      <h2 className="text-xl font-semibold">Career goals</h2>
      {data.goals.length === 0 && <p>Create a goal to plan your next role or build a skill.</p>}
      {data.goals.length > 0 && <div>
        <label htmlFor="career-select" className="font-medium">Open a goal</label>
        <select id="career-select" className={inputClass} value={selected} disabled={busy} onChange={(event) => {
          setSelected(event.target.value); setCreating(false); setError("");
        }}>
          {data.goals.map(({ id, role, archivedAt }) => <option key={id} value={id}>{role}{archivedAt ? " (Archived)" : ""}</option>)}
        </select>
      </div>}
      {data.goals.length > 0 && <button className={buttonClass} type="button" aria-expanded={creating} onClick={() => setCreating(!creating)}>
        {creating ? "Close new goal form" : "New career goal"}
      </button>}
      {(creating || data.goals.length === 0) && <GoalForm {...lists} roles={data.roleDefaults} onSave={store} />}
    </section>
    {goal && <section className="space-y-3 rounded-xl border border-border-strong bg-surface p-4">
      <h2 className="wrap-anywhere text-xl font-semibold">{goal.role}</h2>
      <p>{goal.weeklyMinutes} minutes per week{goal.targetDate && ` · Target ${goal.targetDate}`}{goal.job && ` · ${goal.job.title}`}</p>
      <button type="button" className={buttonClass} disabled={busy} onClick={() => void archive(goal)}>{goal.archivedAt ? "Restore goal" : "Archive goal"}</button>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!goal.archivedAt && <details>
        <summary className="cursor-pointer font-medium">Edit goal</summary>
        <GoalForm key={`${goal.id}:${goal.version}`} goal={goal} {...lists} roles={data.roleDefaults} onSave={store} />
      </details>}
    </section>}
    {goal && !goal.archivedAt && <RoleExploration key={goal.id} goalId={goal.id} provider={data.provider} />}
    {goal && <RoadmapPanel key={goal.id} goal={goal} data={data} onSave={store} />}
  </div>;
}
