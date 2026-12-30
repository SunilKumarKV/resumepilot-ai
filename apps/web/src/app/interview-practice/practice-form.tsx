"use client";

import { AnswerTimer } from "./answer-timer";
import { ValueMeter } from "../../components/ui/value-meter";
import { EmptyState } from "../../components/ui/empty-state";

import { expireSession } from "../../lib/session-feedback";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useFormValidation } from "../../components/ui/use-form-validation";
import { FieldError, fieldFeedback, buttonClass, inputClass, linkClass, readError } from "../../components/form-feedback";
import type { CampusJobOption, JobOption, ResumeOption } from "../compare/comparison-form";

import { EvidenceChip } from "../../components/ui/evidence-chip";
import { MockSessions, mockModes } from "./mock-sessions";

type ProfileOptions = {
  provider: "fake" | "gemini" | "disabled";
  extractedAt: string | null;
  editVersion: number;
  profile: { projects: Array<{ id: string; name: string }> };
};
export type Question = { resumeEvidence?: { label: string; excerpt: string } | null; question: string; points: string[]; source: { kind: keyof typeof sourceLabels; label: string } };
const sourceLabels = {
  project: "Project", role: "Role", required: "Required skill", preferred: "Preferred skill", experience: "Experience requirement",
};

export function PracticeForm({ resumes, jobs, samples, campusJobs, initialResumeId, initialJobChoice, initialMock }: {
  resumes: ResumeOption[]; jobs: JobOption[]; samples: JobOption[]; campusJobs: CampusJobOption[];
  initialResumeId: string; initialJobChoice: string; initialMock: string;
}) {
  const router = useRouter();
  const [resumeId, setResumeId] = useState(initialResumeId);
  const [jobChoice, setJobChoice] = useState(initialJobChoice);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [profile, setProfile] = useState<ProfileOptions | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(Boolean(initialResumeId));
  const [profileError, setProfileError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<keyof typeof mockModes>("mixed");
  const [activeMock, setActiveMock] = useState(initialMock);

  function selectMock(id: string) {
    setActiveMock(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("mock", id);
    else url.searchParams.delete("mock");
    window.history.replaceState(null, "", url);
  }
  const [error, setError] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!resumeId) return;
    const controller = new AbortController();
    async function loadProfile() {
      try {
        const response = await fetch(`/api/resumes/${resumeId}/analysis`, {
          cache: "no-store", signal: controller.signal,
        });
        if (response.status === 401) {
          expireSession();
          return;
        }
        if (!response.ok) throw new Error("Profile unavailable");
        const data: ProfileOptions = await response.json();
        if (!controller.signal.aborted) setProfile(data);
      } catch {
        if (!controller.signal.aborted) setProfileError("The resume profile could not be loaded. Refresh the page to try again.");
      } finally {
        if (!controller.signal.aborted) setLoadingProfile(false);
      }
    }
    void loadProfile();
    return () => controller.abort();
  }, [resumeId, router]);

  function clearPractice() {
    setError("");
    setQuestions([]);
    moveTo(0);
  }

  function moveTo(index: number) {
    setQuestionIndex(index);
    setRevealed(false);
  }

  const reviewed = Boolean(profile?.extractedAt || profile?.editVersion);
  const validation = useFormValidation();
  const fieldErrors = { message: "", fields: validation.fields };

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validate(event.currentTarget)) return;
    if (!profile || !reviewed || profile.provider === "disabled" || loading) return;
    clearPractice();
    setLoading(true);
    const [jobSource, jobId] = jobChoice.split(":");
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const mock = submitter instanceof HTMLButtonElement && submitter.value === "mock";
    try {
      const response = await fetch(mock ? "/api/mock-interviews" : "/api/interview-practice", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeId, jobId, jobSource, projectIds, provider: profile.provider, ...(mock && { mode }) }),
      });
      if (response.status === 401) expireSession();
      else if (response.status >= 500) setError("Interview practice is unavailable right now. Try again later.");
      else if (!response.ok) setError((await readError(response)).message);
      else {
        const data = await response.json();
        if (mock) {
          selectMock(data.id);
          document.getElementById("mock-heading")?.focus();
        } else setQuestions(data.questions);
      }
    } catch {
      setError("The request could not be completed. Check your connection and retry Generate Questions.");
    } finally {
      setLoading(false);
    }
  }

  const current = questions[questionIndex];
  const editResume = `/resumes?resumeId=${resumeId}#resume-analysis`;

  return (
    <>
      <form {...validation.formProps} onSubmit={generate} aria-busy={loading}>
        <fieldset disabled={loading} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="font-medium" htmlFor="practice-resume">Resume</label>
              <select className={inputClass} id="practice-resume" {...fieldFeedback("practice-resume", fieldErrors)} required value={resumeId} onChange={(event) => {
                const id = event.target.value;
                setResumeId(id);
                setProjectIds([]);
                setProfile(null);
                setProfileError("");
                setLoadingProfile(Boolean(id));
                clearPractice();
              }}>
                <option value="">Select a reviewed resume</option>
                {resumes.map(({ id, fileName }) => <option key={id} value={id}>{fileName}</option>)}
              </select>
              <FieldError name="practice-resume" error={validation.fields["practice-resume"]} />
              {!resumes.length && <EmptyState message="A reviewed resume is needed for interview practice." action={{ label: "Upload a resume", href: "/resumes" }} />}
            </div>
            <div>
              <label className="font-medium" htmlFor="practice-job">Job</label>
              <select className={inputClass} id="practice-job" {...fieldFeedback("practice-job", fieldErrors)} required value={jobChoice} onChange={(event) => {
                setJobChoice(event.target.value);
                clearPractice();
              }}>
                <option value="">Select a job</option>
                <optgroup label="Saved jobs">{jobs.map(({ id, title, practice }) => <option key={id} value={`private:${id}`}>{title}{practice && " · Practice copy"}</option>)}</optgroup>
                <optgroup label="Practice examples">{samples.map(({ id, title }) => <option key={id} value={`sample:${id}`}>{title}</option>)}</optgroup>
                {campusJobs.length > 0 && <optgroup label="Live jobs">
                  {campusJobs.map(({ id, title, cell, provider }) => <option key={id} value={`campus:${id}`}>{title} · {cell?.name ?? provider}</option>)}
                </optgroup>}
              </select>
              <FieldError name="practice-job" error={validation.fields["practice-job"]} />
              {!jobs.length && !samples.length && !campusJobs.length && <EmptyState message="Add a job to start interview practice." action={{ label: "Add a job description", href: "/jobs" }} />}
            </div>
          </div>
          {loadingProfile && <p role="status">Loading resume profile…</p>}
          {profileError && <p role="alert">{profileError}</p>}
          {profile && !reviewed && <p>Review your resume profile before generating questions. <Link href={editResume} className={linkClass}>Open resume analysis</Link></p>}
          {reviewed && profile && (
            <fieldset className="space-y-2 rounded-lg border border-border-strong p-4">
              <legend className="px-1 font-medium">Projects (optional, choose up to two)</legend>
              {profile.profile.projects.length === 0 ?
                <p>You can start with role-based questions. <Link href={editResume} className={linkClass}>Add a project in resume analysis</Link> for personalized practice.</p> :
                profile.profile.projects.map(({ id, name }) => {
                  const selected = projectIds.includes(id);
                  return <label key={id} className="flex items-baseline gap-2">
                    <input type="checkbox" checked={selected} disabled={!selected && projectIds.length === 2} onChange={() => {
                      setProjectIds((ids) => selected ? ids.filter((value) => value !== id) : [...ids, id]);
                      clearPractice();
                    }} />
                    {name}
                  </label>;
                })}
            </fieldset>
          )}
          <div>
            <label className="font-medium" htmlFor="mock-mode">Interview session mode</label>
            <select id="mock-mode" className={inputClass} value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
              {Object.entries(mockModes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          {profile?.provider === "gemini" && <p className="text-sm">Generating questions sends Gemini the job title, company, requirements and a short job excerpt. It also sends selected projects and reviewed skills, work and internship evidence after contact filtering.</p>}
          {profile?.provider === "fake" && <p className="text-sm">Test mode</p>}
          {profile?.provider === "disabled" && <p>Interview practice is unavailable right now. Try again later.</p>}
        </fieldset>
        <button type="submit" className={`${buttonClass} mt-4`}
          disabled={loading || !reviewed || !jobChoice || profile?.provider === "disabled"}>
          {loading ? "Generating questions…" : "Generate Questions"}
        </button>
        <button type="submit" value="mock" className={`${buttonClass} ms-2 mt-4`}
          disabled={loading || !reviewed || !jobChoice || profile?.provider === "disabled"}>
          Start interview session
        </button>
      </form>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-danger">{error}</p>}
      {current && (
        <section aria-labelledby="practice-question" className="mt-6 space-y-3 rounded-lg border border-border-strong p-4">
          <div aria-live="polite" className="rounded-ui-control bg-surface-muted p-4">
            <p className="text-sm">Question {questionIndex + 1} of {questions.length}</p>
            <h2 id="practice-question" className="mt-1 text-xl font-semibold">{current.question}</h2>
            <p className="mt-1 text-sm text-ink-muted">{sourceLabels[current.source.kind]} · {current.source.label}</p>
          </div>
          <p className="text-sm text-ink-muted">{current.resumeEvidence === undefined ? "Test mode" : "AI-written from your resume and this job. Use these questions as practice guidance."}</p>
          {current.resumeEvidence !== undefined && <div className="flex flex-wrap gap-3">
            <EvidenceChip subject="Why this question is asked" excerpts={[{ source: "Job fact", excerpt: current.source.label }]} />
            <EvidenceChip subject="Resume evidence" excerpts={current.resumeEvidence ? [{ source: current.resumeEvidence.label, excerpt: current.resumeEvidence.excerpt }] : []}
              note={current.resumeEvidence ? undefined : "Not in your resume"} />
          </div>}
          <ValueMeter label="Question position" value={questionIndex + 1} maximum={questions.length} />
          <AnswerTimer key={questionIndex} />
          <button type="button" className={linkClass} aria-expanded={revealed}
            onClick={() => setRevealed(!revealed)}>{revealed ? "Hide suggested points" : "Reveal suggested points"}</button>
          {revealed && <ul className="list-disc space-y-1 pl-5">{current.points.map((point) => <li key={point}>{point}</li>)}</ul>}
          <div className="flex gap-2">
            <button type="button" className={buttonClass} disabled={questionIndex === 0}
              onClick={() => moveTo(questionIndex - 1)}>Previous</button>
            <button type="button" className={buttonClass} disabled={questionIndex === questions.length - 1}
              onClick={() => moveTo(questionIndex + 1)}>Next</button>
          </div>
        </section>
      )}
      <MockSessions selected={activeMock} onSelect={selectMock} />
    </>
  );
}
