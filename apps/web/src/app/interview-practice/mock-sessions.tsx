"use client";

import { EvidenceChip } from "../../components/ui/evidence-chip";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ValueMeter } from "../../components/ui/value-meter";
import { AnswerTimer } from "./answer-timer";
import { buttonClass, inputClass, linkClass, readError } from "../../components/form-feedback";
import { Dialog } from "../../components/ui/dialog";
import { expireSession } from "../../lib/session-feedback";

export const mockModes = { mixed: "Mixed", technical: "Technical", hr: "HR", behavioral: "Behavioral" } as const;
type Mode = keyof typeof mockModes;
type Provider = "fake" | "gemini" | "disabled";
type SessionSummary = { id: string; role: string; mode: Mode; position: number; updatedAt: string };
type Question = { resumeEvidence?: { label: string; excerpt: string } | null; question: string; kind: Exclude<Mode, "mixed">; points?: string[]; source: { label: string } };
type Feedback = {
  version: string; score: number | null; earned: number; possible: number; assessed: number; total: number; skipped: number; unassessed: number;
  answers: Array<{ position: number; excerpt: string; dimensions: Record<string, number | null>; improvements: string[];
    star: Array<{ element: string; followUp: string }>; followUp: string | null }>;
  plan: string[];
};
type Session = Omit<SessionSummary, "updatedAt"> & {
  totalQuestions: number; questions: Question[]; answers: Array<{ answer: string | null }>; feedback: Feedback | null;
};

async function mockRequest<T>(path = "", method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/mock-interviews${path}`, {
    method, signal, cache: "no-store",
    ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (response.status === 401) expireSession();
  if (!response.ok) throw new Error((await readError(response)).message);
  return response.status === 204 ? undefined as T : response.json();
}

function FeedbackPanel({ feedback }: { feedback: Feedback }) {
  const labels: Record<string, string> = {
    relevance: "Relevance", clarity: "Clarity", evidence: "Supporting evidence", accuracy: "Technical accuracy",
  };
  return <section aria-labelledby="mock-feedback" className="mt-5 space-y-4">
    <h3 id="mock-feedback" className="text-xl font-semibold">Preparation score</h3>
    {feedback.score === null ? <p>No answers could be assessed.</p> : <p className="text-lg font-semibold">{feedback.score}%</p>}
    <p className="text-sm">
      Feedback on this practice session. {feedback.assessed} of {feedback.total} assessed · {feedback.skipped} skipped
      {feedback.unassessed > 0 && ` · ${feedback.unassessed} submitted but unassessable`}.
    </p>
    <p className="text-sm text-ink-muted">
      Rubric {feedback.version}: {feedback.earned} of {feedback.possible} assessable points.
      Each dimension is rated 0 (missing or incorrect), 1 (partial), or 2 (strong).
    </p>
    {feedback.answers.map(({ position, excerpt, dimensions, improvements, star, followUp }) => (
      <details key={position} className="rounded-ui-panel border border-border bg-surface-muted p-4">
        <summary className="cursor-pointer font-medium">Question {position + 1} feedback</summary>
        <blockquote className="mt-3 wrap-anywhere border-s-2 border-link ps-3">“{excerpt}”</blockquote>
        <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
          {Object.entries(dimensions).map(([dimension, score]) => (
            <div className="col-span-full grid grid-cols-[minmax(0,1fr)_auto] gap-1" key={dimension}>
              <dt>{labels[dimension]}</dt><dd>{score === null ? "Not applicable" : `${score}/2`}</dd>
              {score !== null && <dd className="col-span-full"><ValueMeter label={labels[dimension]} value={score} maximum={2} /></dd>}
            </div>
          ))}
        </dl>
        {improvements.length > 0 && <ul className="mt-3 list-disc space-y-1 ps-5">{improvements.map((step) => <li key={step}>{step}</li>)}</ul>}
        {star.length > 0 && <div className="mt-3">
          <h4 className="font-semibold">STAR details to strengthen</h4>
          <ul className="list-disc ps-5">{star.map(({ element, followUp }) => <li key={element}><strong>{element}</strong> · {followUp}</li>)}</ul>
        </div>}
        {followUp && <p className="mt-3"><strong>Follow-up</strong> · {followUp}</p>}
      </details>
    ))}
    <h3 className="text-lg font-semibold">Practice plan</h3>
    {feedback.plan.length > 0 ? <ul className="list-disc space-y-1 ps-5">{feedback.plan.map((step) => <li key={step}>{step}</li>)}</ul>
      : <p>{feedback.assessed ? "Try a new interview for another role or practice mode." : "Start another session and answer at least one question to get a practice plan."}</p>}
  </section>;
}

export function MockSessions({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [provider, setProvider] = useState<Provider>("disabled");
  const [saved, setSaved] = useState<Session | null>(null);
  const [position, setPosition] = useState(0);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [reload, setReload] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [openFeedback, setOpenFeedback] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      try {
        const data = await mockRequest<{ sessions: SessionSummary[]; provider: Provider }>("", "GET", undefined, signal);
        if (signal.aborted) return;
        setSessions(data.sessions);
        setProvider(data.provider);
        if (selected) {
          const session = await mockRequest<Session>(`/${selected}`, "GET", undefined, signal);
          if (signal.aborted) return;
          setSaved(session);
          setPosition(Math.min(session.position, session.totalQuestions - 1));
          setAnswer("");
          setOpenFeedback(Boolean(session.feedback));
        }
      } catch (error) {
        if (!signal.aborted) setError(error instanceof Error ? error.message : "Could not open interview sessions. Try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [selected, reload]);

  function select(id: string) {
    setError("");
    setSaved(null);
    setAnswer("");
    onSelect(id);
  }

  async function act(kind: "answer" | "skip" | "evaluate" | "delete") {
    if (!saved || busy) return;
    setError("");
    setBusy(kind);
    try {
      if (kind === "delete") {
        await mockRequest(`/${saved.id}`, "DELETE");
        setSessions((items) => items?.filter(({ id }) => id !== saved.id) ?? null);
        setDeleteOpen(false);
        select("");
        toast.success("Interview session deleted.");
        return;
      }
      const updated = kind === "evaluate"
        ? await mockRequest<Session>(`/${saved.id}/evaluate`, "POST", { provider, consent: true })
        : await mockRequest<Session>(`/${saved.id}`, "PATCH", { position, answer: kind === "skip" ? null : answer });
      setSaved(updated);
      setSessions((items) => items?.map((item) => item.id === saved.id ? { ...item, position: updated.position } : item) ?? null);
      if (kind === "evaluate") setOpenFeedback(true);
      else setAnswer("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not update the interview. Try again.");
    } finally {
      setBusy("");
    }
  }

  const session = saved?.id === selected ? saved : null;
  const question = session?.questions[position];
  const completed = Boolean(session && session.position === session.totalQuestions);
  const answered = session && position < session.position;
  return <section id="mock-interviews" aria-labelledby="mock-heading" className="mt-8 space-y-4 border-t border-border pt-5">
    <h2 id="mock-heading" tabIndex={-1} className="text-xl font-semibold">Saved interview sessions</h2>
    {error && <div role="alert" className="space-y-2">
      <p className="text-danger">{error}</p>
      {(!session || !busy) && <button type="button" className={linkClass} onClick={() => { setError(""); setReload((value) => value + 1); }}>Reload saved interviews</button>}
    </div>}
    {!sessions && !error && <p role="status">Loading saved interviews…</p>}
    {sessions?.length === 0 && <p>Choose a reviewed resume, a job, and a mode above to start an interview session.</p>}
    {Boolean(sessions?.length) && <div>
      <label htmlFor="saved-mock" className="font-medium">Open a saved interview</label>
      <select id="saved-mock" className={inputClass} value={selected} disabled={Boolean(busy)} onChange={(event) => select(event.target.value)}>
        <option value="">Select an interview</option>
        {sessions?.map(({ id, role, mode, position, updatedAt }) => <option key={id} value={id}>
          {role} · {mockModes[mode]} · {position} answered · {new Date(updatedAt).toLocaleDateString(undefined, { timeZone: "UTC" })}
        </option>)}
      </select>
    </div>}
    {selected && !session && !error && <p role="status">Opening interview…</p>}
    {session && question && <div className="space-y-4 rounded-lg border border-border-strong p-4" aria-busy={Boolean(busy)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{session.role} · {mockModes[session.mode]}</h3>
        <button type="button" className="font-medium text-danger hover:underline" disabled={Boolean(busy)} onClick={() => setDeleteOpen(true)}>Delete interview</button>
      </div>
      <div aria-live="polite" className="rounded-ui-control border border-border bg-surface-muted p-4">
        <p className="text-sm text-ink-muted">Interview question {position + 1} of {session.totalQuestions} · {mockModes[question.kind]} · {question.source.label}</p>
        <h4 className="mt-1 text-lg font-semibold">{question.question}</h4>
      </div>
      {question && question.resumeEvidence !== undefined && <div className="flex flex-wrap gap-2">
        <p className="text-sm text-ink-muted">AI-written from your resume and this job. Use these questions as practice guidance.</p>
        <EvidenceChip subject="Why this question is asked" excerpts={[{ source: "Job fact", excerpt: question.source.label }]} />
        <EvidenceChip subject="Resume evidence" excerpts={question.resumeEvidence
          ? [{ source: question.resumeEvidence.label, excerpt: question.resumeEvidence.excerpt }] : []}
          note={question.resumeEvidence ? undefined : "Not in your resume"} />
      </div>}
      <p className="text-sm text-ink-muted">{session.position} of {session.totalQuestions} answered or skipped</p>
      <ValueMeter label="Questions answered or skipped" value={session.position} maximum={session.totalQuestions} />
      {!answered && <AnswerTimer key={`${session.id}:${position}`} />}
      {answered ? <>
        <p className="whitespace-pre-wrap wrap-anywhere">{session.answers[position]?.answer ?? "Question skipped."}</p>
        <details><summary className="cursor-pointer font-medium">Suggested answer points</summary>
          <ul className="list-disc ps-5">{question.points?.map((point) => <li key={point}>{point}</li>)}</ul>
        </details>
      </> : <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void act("answer"); }}>
        <label htmlFor="mock-answer" className="font-medium">Your answer</label>
        <textarea id="mock-answer" className={inputClass} rows={5} maxLength={1500} required
          value={answer} disabled={Boolean(busy)} onChange={(event) => setAnswer(event.target.value)}
          aria-describedby="mock-answer-limit" />
        <p id="mock-answer-limit" className="text-sm text-ink-muted">{answer.length}/1,500 characters. Leave out contact details and confidential information.</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonClass} disabled={Boolean(busy) || !answer.trim()}>{busy === "answer" ? "Saving…" : "Save answer"}</button>
          <button type="button" className={buttonClass} disabled={Boolean(busy)} onClick={() => void act("skip")}>{busy === "skip" ? "Skipping…" : "Skip question"}</button>
        </div>
      </form>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={Boolean(busy) || position === 0} onClick={() => setPosition(position - 1)}>Previous question</button>
        <button type="button" className={buttonClass} disabled={Boolean(busy) || position + 1 >= session.questions.length} onClick={() => setPosition(position + 1)}>Next question</button>
      </div>
      {completed && !session.feedback && <div className="space-y-2 border-t border-border pt-3">
        <p>{provider === "gemini" ? "Evaluate answers sends each answered question, its answer, the job title, and the question topic to Gemini."
          : provider === "fake" ? "Test mode"
            : "Evaluation is unavailable until an AI provider is configured. Your answers are saved."}</p>
        <button type="button" className={buttonClass} disabled={Boolean(busy) || provider === "disabled"} onClick={() => void act("evaluate")}>
          {busy === "evaluate" ? "Evaluating answers…" : "Evaluate answers"}
        </button>
      </div>}
      {openFeedback && session.feedback && <FeedbackPanel feedback={session.feedback} />}
    </div>}
    <Dialog open={deleteOpen} onOpenChange={setDeleteOpen} dismissible={!busy} title="Delete interview session?">
      {deleteOpen && error && <p role="alert" className="text-danger">{error}</p>}
      <p>This removes the saved questions, answers, and feedback.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={Boolean(busy)} onClick={() => setDeleteOpen(false)}>Keep interview</button>
        <button type="button" className={buttonClass} disabled={Boolean(busy)} onClick={() => void act("delete")}>{busy ? "Deleting…" : "Delete permanently"}</button>
      </div>
    </Dialog>
  </section>;
}
