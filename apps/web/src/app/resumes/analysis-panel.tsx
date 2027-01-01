"use client";

import { ProgressStages, type ProgressStep } from "../../components/ui/progress-stages";
import { toast } from "sonner";

import { expireSession } from "../../lib/session-feedback";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { analysisFailureMessage, useAnalysisJob } from "./analysis-job";
import { buttonClass, inputClass, linkClass, readError } from "../../components/form-feedback";

import { ResumeQualityPanel, type EditorialSuggestion, type Quality } from "./resume-quality-panel";
import { ProjectCoach } from "./project-coach";

const labels = {
  skills: "Skills",
  education: "Education",
  projects: "Projects",
  internships: "Internships",
  workExperience: "Work experience",
  certifications: "Certifications",
} as const;
type Section = keyof typeof labels;
const sections = Object.keys(labels) as Section[];
type CandidateEntry = { id: string; name: string; details: string | null; approvedBullets?: string[] };
type ProfileEntry = CandidateEntry & (
  { origin: "candidate" } | { origin: "ai"; sourceExcerpt: string }
);
type Analysis = {
  provider: "fake" | "gemini" | "disabled";
  extractedAt: string | null;
  fallbackAvailable?: boolean;
  editVersion: number;
  profile: Record<Section, ProfileEntry[]>;
  quality: Quality;
  readOnly: boolean;
  edits: Record<Section, { entries: CandidateEntry[]; hidden: string[] }>;
};
type Editor = { section: Section; original?: ProfileEntry; name: string; details: string; bullets?: string[] };

export function AnalysisPanel({ resumeId, extractedText }: { resumeId: string; extractedText: string }) {
  const path = `/api/resumes/${resumeId}/analysis`;
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [reload, setReload] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [coach, setCoach] = useState<{ project: ProfileEntry | null } | null>(null);
  const [pending, setPending] = useState<"edit" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [allowFallback, setAllowFallback] = useState(false);
  const queue = useAnalysisJob(resumeId, () => setReload((value) => value + 1));
  const profileReady = analysis !== null;

  useEffect(() => {
    if (!profileReady || !location.hash.startsWith("#resume-section-")) return;
    const target = document.getElementById(location.hash.slice(1));
    target?.focus();
  }, [profileReady]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(path, { cache: "no-store", signal: controller.signal });
        if (response.status === 401) expireSession();
        else if (!response.ok) setError((await readError(response)).message);
        else setAnalysis(await response.json());
      } catch {
        if (!controller.signal.aborted) setError("The profile could not be loaded. Try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [path, reload]);

  async function save(data: unknown): Promise<boolean> {
    setPending("edit");
    setError("");
    setNotice("");
    try {
      const response = await fetch(path, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      if (response.status === 401) { expireSession(); return false; }
      if (!response.ok) {
        setError((await readError(response)).message);
        toast.error("Resume analysis could not be updated.");
        return false;
      }
      setAnalysis(await response.json());
      setNotice("Correction saved.");
      toast.success("Resume profile updated.");
      return true;
    } catch {
      setError("The request could not be completed. Try again.");
      return false;
    } finally { setPending(null); }
  }

  async function change(section: Section, original?: ProfileEntry, replacement?: CandidateEntry) {
    if (!analysis) return false;
    const { entries, hidden } = analysis.edits[section];
    const changes = {
      entries: entries.filter(({ id }) => id !== original?.id),
      hidden: original?.origin === "ai" ? [...hidden, original.id] : hidden,
    };
    if (replacement) changes.entries.push(replacement);
    return save({
      editVersion: analysis.editVersion,
      edits: { ...analysis.edits, [section]: changes },
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || !editor.name.trim()) return;
    const saved = await change(editor.section, editor.original, {
      id: editor.original?.origin === "candidate" ? editor.original.id : crypto.randomUUID(),
      name: editor.name.trim(),
      details: editor.details.trim() || null,
      approvedBullets: editor.bullets?.map((bullet) => bullet.trim()).filter(Boolean) ?? editor.original?.approvedBullets,
    });
    if (saved) setEditor(null);
  }

  async function saveBullet(projectId: string | undefined, title: string, text: string) {
    const original = analysis?.profile.projects.find(({ id }) => id === projectId);
    if (projectId && !original) {
      setError("That project is no longer available. Reload the profile before saving.");
      return null;
    }
    const bullets = original?.approvedBullets ?? [];
    if (bullets.includes(text)) return original?.id ?? null;
    if (bullets.length >= 12) {
      setError("This project already has 12 approved bullets.");
      return null;
    }
    const id = original?.origin === "candidate" ? original.id : crypto.randomUUID();
    const saved = await change("projects", original, {
      id,
      name: original?.name ?? title,
      details: original?.details ?? null,
      approvedBullets: [...bullets, text],
    });
    return saved ? id : null;
  }

  function reviewEditorial({ original: excerpt, target, suggestion }: EditorialSuggestion) {
    if (!analysis || !target) return;
    const original = analysis.profile[target.section].find(({ id }) => id === target.id);
    const current = target.bulletIndex === undefined ? original?.details : original?.approvedBullets?.[target.bulletIndex];
    if (!original || current?.trim() !== excerpt) {
      setError("This source changed. Request new editorial feedback before editing.");
      return;
    }
    const bullets = target.bulletIndex === undefined ? undefined : original.approvedBullets?.map((text, index) =>
      target.bulletIndex === index ? suggestion : text);
    setEditor({ section: target.section, original, name: original.name,
      details: target.bulletIndex === undefined ? suggestion : original.details ?? "", bullets });
    requestAnimationFrame(() => document.getElementById(bullets ? `editorial-bullet-${target.bulletIndex}` : "entry-details")?.focus());
  }

  function refreshProfile() {
    setError("");
    setReload((current) => current + 1);
  }

  if (!analysis) {
    return (
      <section className="mt-8" aria-label="Resume analysis">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button type="button" className={linkClass} onClick={refreshProfile}>Retry loading profile</button>
          </>
        ) : <p role="status">Loading analysis…</p>}
      </section>
    );
  }

  return (
    <section className="mt-8 border-t border-border pt-6" aria-labelledby="analysis-title">
      <h2 id="analysis-title" className="text-xl font-semibold">Resume analysis</h2>
      {analysis.readOnly ? <p className="mt-2 text-sm text-ink-muted">
        Open the <a className={linkClass} href={`/resume-editor?resumeId=${resumeId}`}>resume builder</a> to edit a draft or duplicate a saved version.
      </p> : analysis.provider === "disabled" ? (
        <p id="analysis-transfer" className="mt-2 text-sm text-ink-muted">
          Analysis is unavailable. You can still review and edit your saved profile.
        </p>
      ) : (
        <>
          <p id="analysis-transfer" className="mt-2 text-sm text-ink-muted">
            {analysis.provider === "gemini"
              ? "Analyze Resume sends up to 20,000 characters of your resume text to Google Gemini. Common contact fields, emails, phone numbers, and links are filtered, but other personal details may remain."
              : "Test mode. Resume analysis runs locally."}{" "}<a className={linkClass} href="/data-privacy">AI data use</a>
          </p>
          {analysis.provider === "gemini" && analysis.fallbackAvailable && <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={allowFallback} disabled={queue.submitting || queue.active}
              onChange={(event) => setAllowFallback(event.target.checked)} />
            Allow one retry with another Google Gemini model if the first model is temporarily unavailable.
            It receives the same filtered resume text.
          </label>}
          <button type="button" aria-describedby={`analysis-transfer${queue.job?.state === "failed" ? " analysis-job-status" : ""}`} className={`${buttonClass} mt-3`}
            disabled={!queue.known || queue.active || queue.submitting || pending !== null || Boolean(editor) || Boolean(coach)}
            onClick={() => {
              if (analysis.provider !== "disabled") void queue.enqueue(analysis.provider, Boolean(analysis.fallbackAvailable && allowFallback));
            }}>
            {queue.submitting ? "Submitting analysis…" : queue.job?.state === "failed" ? "Retry analysis" : "Analyze Resume"}
          </button>
        </>
      )}
      <div id="analysis-job-status" role="status" className="mt-3 text-sm font-medium" aria-live="polite">
        {queue.job?.state === "queued" && "Analysis queued."}
        {queue.job?.state === "running" && "Analysis running."}
        {queue.job?.state === "succeeded" && analysis.extractedAt && "Analysis ready for review."}
        {queue.job?.state === "failed" && analysisFailureMessage(queue.job.failure, !analysis.readOnly && analysis.provider !== "disabled")}
      </div>
      {queue.job && <ProgressStages label="Resume analysis progress" steps={[
        { label: "Queue", state: queue.job.state === "queued" ? "queued" : "completed" },
        { label: "Analysis job", state: queue.job.state === "succeeded" ? "completed" :
          queue.job.state === "queued" ? "waiting" : queue.job.state },
        { label: "Results available", state: queue.job.state === "succeeded" && analysis.extractedAt ? "completed" : "waiting" },
      ] satisfies ProgressStep[]} />}
      {queue.job?.usage && <p className="text-sm text-ink-muted">
        {queue.job.reused ? "Reused a validated result. No provider call." :
          `Provider calls ${queue.job.usage.providerCalls} · fallback calls ${queue.job.usage.fallbackCalls} · tokens ${queue.job.usage.totalTokens ?? "unknown"} · estimated cost ${queue.job.usage.estimatedUsd === null ? "unknown" : `USD ${queue.job.usage.estimatedUsd}`}`}
        {queue.job.provenance && ` · ${queue.job.provenance.model} · ${queue.job.provenance.promptVersion}`}
      </p>}
      {queue.error && <p role="alert" className="text-sm text-danger">{queue.error}</p>}
      {notice && <p role="status" className="mt-3 text-sm font-medium text-link">{notice}</p>}
      {error && (
        <div className="mt-3">
          <p role="alert" className="text-sm font-medium text-danger">{error}</p>
          <button type="button" className={linkClass} disabled={pending !== null} onClick={refreshProfile}>
            Reload saved profile
          </button>
        </div>
      )}
      <ResumeQualityPanel extractedText={extractedText} quality={analysis.quality} provider={analysis.provider} resumeId={resumeId}
        editVersion={analysis.editVersion} readOnly={analysis.readOnly} editing={Boolean(editor || coach || pending)} onReview={reviewEditorial} />
      <div className="mt-5 space-y-5">
        {sections.map((section) => (
          <section key={section} id={`resume-section-${section}`} tabIndex={-1} aria-label={labels[section]}>
            <h3 className="font-semibold">{labels[section]}</h3>
            {analysis.profile[section].length === 0 && <p className="mt-1 text-sm text-ink-muted">No entries.</p>}
            <ul className="mt-2 space-y-3">
              {analysis.profile[section].map((entry) => (
                <li key={entry.id} className="rounded-lg border border-border p-3 wrap-anywhere">
                  <p className="font-medium">{entry.name}</p>
                  {entry.details && <p className="text-sm text-ink-muted">{entry.details}</p>}
                  <p className="mt-1 text-sm text-ink-muted">
                    {entry.origin === "ai" ? "AI-extracted" : "Candidate-supplied"}
                  </p>
                  {entry.origin === "ai" && (
                    <blockquote aria-label="Source excerpt" className="mt-2 border-l-2 border-link pl-3 text-sm whitespace-pre-wrap">
                      {entry.sourceExcerpt}
                    </blockquote>
                  )}
                  {!!entry.approvedBullets?.length && (
                    <div className="mt-2">
                      <p className="text-sm font-medium">Candidate-approved bullets</p>
                      <ul className="list-disc pl-5 text-sm">
                        {entry.approvedBullets.map((bullet, index) => <li key={index}>{bullet}</li>)}
                      </ul>
                    </div>
                  )}
                  {!analysis.readOnly && <div className="mt-2 flex flex-wrap gap-4 text-sm">
                    <button type="button" className={linkClass} aria-label={`Edit ${entry.name}`}
                      disabled={pending !== null || Boolean(editor) || Boolean(coach)} onClick={() => setEditor({
                        section, original: entry, name: entry.name, details: entry.details ?? "",
                      })}>Edit</button>
                    <button type="button" className="text-danger hover:underline" aria-label={`Remove ${entry.name}`}
                      disabled={pending !== null || Boolean(editor) || Boolean(coach)} onClick={() => void change(section, entry)}>
                      Remove
                    </button>
                    {section === "projects" && (
                      <button type="button" className={linkClass} disabled={pending !== null || Boolean(editor) || Boolean(coach)}
                        onClick={() => setCoach({ project: entry })}>Coach {entry.name}</button>
                    )}
                  </div>}
                </li>
              ))}
            </ul>
            {!analysis.readOnly && section === "projects" && (
              coach
                ? <ProjectCoach project={coach.project} resumeId={resumeId} provider={analysis.provider}
                    saving={pending !== null} onSave={saveBullet} onClose={() => setCoach(null)} />
                : <button type="button" className={`${linkClass} mt-2 block text-sm`}
                    disabled={pending !== null || Boolean(editor)} onClick={() => setCoach({ project: null })}>
                    Start Project Coach
                  </button>
            )}
            {!analysis.readOnly && (editor?.section === section ? (
              <form onSubmit={submit} className="mt-3 space-y-3 rounded-lg border border-border p-3">
                <div>
                  <label className="text-sm font-medium" htmlFor="entry-name">Entry name</label>
                  <input id="entry-name" className={inputClass} maxLength={120} required value={editor.name}
                    disabled={pending !== null} onChange={(event) => setEditor({ ...editor, name: event.target.value })} />
                </div>
                <div>
                  <label className="text-sm font-medium" htmlFor="entry-details">Details (optional)</label>
                  <textarea id="entry-details" className={inputClass} maxLength={180} value={editor.details}
                    disabled={pending !== null} onChange={(event) => setEditor({ ...editor, details: event.target.value })} />
                </div>
                {editor.bullets?.map((bullet, index) => <div key={index}>
                  <label className="text-sm font-medium" htmlFor={`editorial-bullet-${index}`}>Approved bullet {index + 1}</label>
                  <textarea id={`editorial-bullet-${index}`} className={inputClass} maxLength={350} value={bullet}
                    disabled={pending !== null} onChange={(event) => setEditor({
                      ...editor, bullets: editor.bullets?.map((value, at) => at === index ? event.target.value : value),
                    })} />
                </div>)}
                <div className="flex gap-4">
                  <button className={buttonClass} disabled={pending !== null || !editor.name.trim()} type="submit">
                    {pending === "edit" ? "Saving…" : "Save correction"}
                  </button>
                  <button className={linkClass} disabled={pending !== null} type="button" onClick={() => setEditor(null)}>Cancel</button>
                </div>
              </form>
            ) : (
              <button type="button" className={`${linkClass} mt-2 text-sm`}
                disabled={pending !== null || Boolean(editor) || Boolean(coach)}
                onClick={() => setEditor({ section, name: "", details: "" })}>Add entry to {labels[section]}</button>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}
