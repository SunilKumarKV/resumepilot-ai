"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { candidateApi } from "../../lib/candidate-api";
import { MatchResultView, type MatchResult } from "../../components/match-result";
import { ProgressStages, type ProgressStep } from "../../components/ui/progress-stages";
import { Button } from "../../components/ui/button";
import { Select } from "../../components/ui/select";
import type { comparisonOptions } from "../compare/comparison-options";

type Options = NonNullable<Awaited<ReturnType<typeof comparisonOptions>>>;
type Kind = "tailoring" | "interview" | "career";
type Suggestion = { kind: string; original: string; text: string };
type Question = { question: string; points: string[]; source: { label: string } };
type Milestone = { title: string; task: string; minutes: number; evidence: { topic: string } };
type Step = { id: string; kind: Kind; revision: string; error: string | null; attempts: number; savedResumeId: string | null;
  state: "queued" | "running" | "failed" | "completed" | "skipped";
  result: { suggestions?: Suggestion[]; questions?: Question[]; milestones?: Milestone[] } | null };
type Plan = {
  id: string; resumeId: string; fileName: string; jobId: string; jobSource: string; jobTitle: string;
  revision: string; latestRevision: string; cancelledAt: string | null; comparison: MatchResult | null;
  provider: "fake" | "gemini" | "disabled"; allowance: { remaining: number; resetsAt: string };
  requirements: { required: string[]; preferred: string[]; years: number | null };
  plan: { tailoring: { id: string; text: string }[]; interview: { id: string; name: string }[]; career: { kind: string; topic: string }[] };
  steps: Step[];
};
type Saved = { id: string; cancelledAt: string | null; createdAt: string; resume: { fileName: string } };

const names: Record<Kind, string> = { tailoring: "Tailoring", interview: "Interview practice", career: "Career learning plan" };
const states = { queued: "Queued", running: "Running", failed: "Failed", completed: "Completed", skipped: "Skipped" };
const errors: Record<string, string> = {
  source_changed: "The approved source or provider changed. Reopen the workflow and review the current inputs.",
  provider_timeout: "The provider timed out. Retry this step when ready.",
  rate_limited: "The AI service is busy. Retry after the request limit resets.",
  worker_interrupted: "The worker could not complete this step after several attempts.",
  step_failed: "This step could not be completed. Earlier results are still available.",
};
const panel = "grid gap-3 rounded-xl border border-border bg-surface-muted p-4";
const date = (value: string) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));

function StepOutput({ step, canApply, apply }: { step: Step; canApply: boolean; apply: (items: number[]) => void }) {
  const [accepted, setAccepted] = useState<number[]>([]);
  if (!step.result) return null;
  const { suggestions, questions, milestones } = step.result;
  return <>
    {suggestions && <fieldset className="grid gap-2">
      <legend className="font-medium">Review suggested edits</legend>
      <p className="text-sm text-ink-muted">Select the edits you approve, then save a new version to apply them.</p>
      {suggestions.map((item, index) => <label key={index} className="flex items-start gap-2 rounded-lg border border-border bg-surface p-3">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-brand" disabled={!canApply || Boolean(step.savedResumeId)}
          checked={accepted.includes(index)} onChange={(event) => setAccepted(event.target.checked
            ? [...accepted, index] : accepted.filter((item) => item !== index))} />
        <span className="min-w-0 wrap-anywhere">
          <strong>Accept {item.kind} {index + 1}</strong>
          <span className="block text-sm text-ink-muted">Evidence · {item.original}</span>
          <span className="block">{item.text}</span>
        </span>
      </label>)}
      {step.savedResumeId ? <Link className="text-link underline" href={`/resume-editor?resumeId=${step.savedResumeId}`}>Open the saved version</Link>
        : canApply && <Button className="justify-self-start" disabled={accepted.length === 0} onClick={() => apply(accepted)}>Save accepted edits as a new version</Button>}
    </fieldset>}
    {questions && <ol className="grid list-decimal gap-3 pl-5">{questions.map((question, index) => <li key={index}>
      <p className="font-medium">{question.question}</p>
      <p className="text-sm text-ink-muted">Source · {question.source.label}</p>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-link">Reveal suggested points</summary>
        <ul className="list-disc pl-5">{question.points.map((point) => <li key={point}>{point}</li>)}</ul>
      </details>
    </li>)}</ol>}
    {milestones && <ol className="grid list-decimal gap-3 pl-5">{milestones.map((milestone, index) => <li key={index}>
      <p className="font-medium">{milestone.title} · {milestone.minutes} minutes</p>
      <p>{milestone.task}</p><p className="text-sm text-ink-muted">Source · {milestone.evidence.topic}</p>
    </li>)}</ol>}
  </>;
}

function ActivePlan({ id, changed }: { id: string; changed: () => void }) {
  const [plan, setPlan] = useState<Plan>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const refresh = useCallback(async () => {
    try {
      setPlan(await candidateApi<Plan>(`/workflows/${id}`));
      setError("");
    } catch (error) { setError((error as Error).message); }
  }, [id]);
  useEffect(() => {
    const request = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(request);
  }, [refresh]);
  const active = Boolean(plan?.steps.some(({ state }) => state === "queued" || state === "running"));
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void refresh(), 1250);
    return () => clearInterval(timer);
  }, [active, refresh]);

  async function action(path: string, body?: unknown) {
    setPending(true);
    try {
      await candidateApi(`/workflows/${id}${path}`, "POST", body);
      if (path.endsWith("/apply")) toast.success("Saved a new resume version.");
      await refresh();
      changed();
    } catch (error) {
      toast.error((error as Error).message);
      await refresh();
    } finally { setPending(false); }
  }

  if (!plan) return error ? <div role="alert" className={panel}>{error}<Button variant="secondary" onClick={() => void refresh()}>Retry</Button></div>
    : <p role="status">Loading preparation plan…</p>;
  const stale = plan.revision !== plan.latestRevision;
  const compareUrl = `/compare?${new URLSearchParams({ resumeId: plan.resumeId, jobId: plan.jobId, jobSource: plan.jobSource })}`;
  const timeline = (Object.entries(names) as [Kind, string][]).map(([kind, label]): ProgressStep => ({
    label,
    state: plan.steps.find((step) => step.kind === kind && step.revision === plan.revision)?.state ??
      (plan.cancelledAt ? "not_started" : "waiting"),
  }));
  return <div className="grid gap-4">
    {error && <p role="alert" className="text-danger">{error}</p>}
    <section className={panel} aria-labelledby="preparation-summary">
      <h2 id="preparation-summary" className="text-xl font-semibold">{plan.jobTitle}</h2>
      <p className="wrap-anywhere">Selected resume · {plan.fileName}</p>
      <p>AI allowance · {plan.allowance.remaining} remaining. Resets {date(plan.allowance.resetsAt)} UTC.</p>
      {plan.cancelledAt && <p role="status">Workflow cancelled. Completed results remain available.</p>}
      {stale && <div className="grid justify-items-start gap-2" role="status">
        <p>The selected resume or job changed. Review the current requirements and match before approving any further steps.</p>
        {!plan.cancelledAt && <Button disabled={pending} onClick={() => void action("/review", { revision: plan.latestRevision })}>Review updated inputs</Button>}
      </div>}
      <p>Required skills · {plan.requirements.required.join(", ") || "Unspecified"}</p>
      <p>Preferred skills · {plan.requirements.preferred.join(", ") || "Unspecified"}</p>
      <p>Minimum experience · {plan.requirements.years === null ? "Unspecified" : `${plan.requirements.years} years`}</p>
      {plan.jobSource === "private" && <Link className="text-link underline" href="/jobs">Review or analyze the job description</Link>}
      {!plan.comparison && <Link className="text-link underline" href={`/resumes?resumeId=${plan.resumeId}#resume-analysis`}>Review or analyze the resume profile</Link>}
    </section>
    <ProgressStages label="Preparation progress" steps={timeline} />
    {plan.comparison && <><MatchResultView result={plan.comparison} /><Link className="text-link underline" href={compareUrl}>Open in Compare</Link></>}
    {(Object.entries(names) as [Kind, string][]).map(([kind, name]) => {
      const history = plan.steps.filter((step) => step.kind === kind);
      const step = history.find(({ revision }) => revision === plan.revision);
      const available = Boolean(plan.comparison && !stale && !plan.cancelledAt && plan.provider !== "disabled" &&
        (kind !== "tailoring" || plan.plan.tailoring.length));
      const approve = !step || (step.state === "failed" && step.attempts < 3 && step.error !== "source_changed");
      return <section className={panel} key={kind} aria-label={name}>
        <h2 className="text-lg font-semibold">{name}</h2>
        <p role="status">{step ? states[step.state] : plan.cancelledAt ? "Skipped" : "Waiting for review"}</p>
        <p>{step ? "This step uses its original allowance reservation." : "Approval uses one AI request."}</p>
        {kind === "tailoring" && <details><summary className="cursor-pointer text-link">Job requirements and selected resume facts</summary>
          {plan.plan.tailoring.length ? <ul className="list-disc pl-5">{plan.plan.tailoring.map(({ id, text }) => <li key={id}>{text}</li>)}</ul>
            : <p>No usable resume facts were selected.</p>}</details>}
        {kind === "interview" && <p>Uses the listed job requirements and {plan.plan.interview.map(({ name }) => name).join(", ") || "role-based context"}.</p>}
        {kind === "career" && <p>Uses {plan.plan.career.map(({ topic }) => topic).join(", ") || "reviewed job requirements"} to build a two-hour practice plan.</p>}
        <p className="text-sm text-ink-muted">{plan.provider === "gemini" ? "Approval sends the selected context to Gemini."
          : plan.provider === "fake" ? "The fake provider uses this context locally." : "AI provider unavailable."}</p>
        {step?.error && <p role="alert">{errors[step.error] ?? "This step could not be completed."}</p>}
        <div className="flex flex-wrap gap-2">
          {approve && available && <Button loading={pending} onClick={() => void action(`/steps/${kind}/approve`, {
            consent: true, revision: plan.revision, provider: plan.provider,
          })}>{step ? `Retry ${name.toLowerCase()}` : `Approve ${name.toLowerCase()}`}</Button>}
          {!step && !stale && !plan.cancelledAt && <Button variant="secondary" disabled={pending}
            onClick={() => void action(`/steps/${kind}/skip`)}>Skip {name.toLowerCase()}</Button>}
        </div>
        {history.filter(({ state }) => state === "completed").map((completed) => <div key={completed.id} className="ai-result-reveal grid gap-2">
          {completed.revision !== plan.revision && <p className="text-sm text-ink-muted">Completed for an earlier revision.</p>}
          <StepOutput step={completed} canApply={available && !pending && completed.revision === plan.revision}
            apply={(accept) => void action(`/steps/${completed.id}/apply`, { consent: true, revision: plan.revision, accept })} />
        </div>)}
      </section>;
    })}
    {!plan.cancelledAt && <Button variant="danger" className="justify-self-start" disabled={pending}
      onClick={() => void action("/cancel")}>Cancel workflow</Button>}
  </div>;
}

export function Preparation({ options, selection }: { options: Options; selection: { id?: string; resumeId?: string; jobId?: string; jobSource?: string } }) {
  const router = useRouter();
  const [saved, setSaved] = useState<Saved[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const requestId = useRef<string | null>(null);
  const refresh = useCallback(() => {
    void candidateApi<Saved[]>("/workflows").then((items) => { setSaved(items); setError(""); })
      .catch(() => setError("Saved workflows could not be loaded."));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const [jobSource, jobId] = String(values.get("job")).split(":");
    requestId.current ??= crypto.randomUUID();
    setPending(true);
    try {
      const { id } = await candidateApi<{ id: string }>("/workflows", "POST", { resumeId: values.get("resume"), jobSource, jobId, requestId: requestId.current });
      requestId.current = null;
      router.push(`/preparation?id=${id}`);
      refresh();
    } catch (error) { toast.error((error as Error).message); }
    finally { setPending(false); }
  }

  return <div className="grid gap-4">
    <form onSubmit={open} className={panel} onChange={() => { requestId.current = null; }}>
      <h2 className="text-lg font-semibold">Start a preparation plan</h2>
      <label className="grid gap-1">Resume version
        <Select name="resume" required defaultValue={selection.resumeId ?? ""}>
          <option value="">Choose a resume</option>
          {options.resumes.map(({ id, fileName, createdAt }) => <option key={id} value={id}>{fileName} · {date(createdAt)}</option>)}
        </Select>
      </label>
      <label className="grid gap-1">Job
        <Select name="job" required defaultValue={selection.jobId ? `${selection.jobSource}:${selection.jobId}` : ""}>
          <option value="">Choose a job</option>
          {([[options.jobs, "private", "Private jobs"], [options.campusJobs, "campus", "Live and campus jobs"],
            [options.samples, "sample", "Practice jobs"]] as const).map(([jobs, source, label]) =>
            <optgroup key={source} label={label}>{jobs.map(({ id, title }) => <option key={id} value={`${source}:${id}`}>{title}</option>)}</optgroup>)}
        </Select>
      </label>
      <Button type="submit" loading={pending} className="justify-self-start">Open preparation plan</Button>
    </form>
    {selection.id && <ActivePlan key={selection.id} id={selection.id} changed={refresh} />}
    <section className={panel} aria-labelledby="saved-preparation-heading">
      <h2 id="saved-preparation-heading" className="text-lg font-semibold">Saved preparation plans</h2>
      {error ? <p role="alert">{error} <button type="button" onClick={refresh} className="text-link underline">Retry</button></p> :
        saved.length === 0 ? <p>No plans yet. Choose a resume and job to get started.</p> :
          <ul className="grid gap-2">{saved.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2">
            <Link className="wrap-anywhere text-link underline" href={`/preparation?id=${item.id}`}>
              {item.resume.fileName} · {date(item.createdAt)}{item.cancelledAt ? " · Cancelled" : ""}
            </Link>
            <Button size="sm" variant="ghost" onClick={async () => {
              if (!window.confirm("Delete this plan and its generated suggestions? Saved resume versions will remain in your library.")) return;
              try {
                await candidateApi(`/workflows/${item.id}`, "DELETE");
                if (selection.id === item.id) router.replace("/preparation");
                refresh();
              } catch (error) { toast.error((error as Error).message); }
            }}>Delete plan</Button>
          </li>)}</ul>}
    </section>
  </div>;
}
