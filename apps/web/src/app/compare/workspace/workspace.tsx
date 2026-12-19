"use client";

import { toast } from "sonner";
import { Check, Clock3, X } from "lucide-react";
import { InlineDiff } from "../../../components/ui/inline-diff";
import { KeywordReview } from "./keyword-review";
import { SkillsOptimizerPanel } from "./skills-optimizer-panel";
import { Button } from "../../../components/ui/button";
import { EmptyState } from "../../../components/ui/empty-state";

import { expireSession } from "../../../lib/session-feedback";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, inputClass, linkClass } from "../../../components/form-feedback";
import type { CampusJobOption, JobOption, ResumeOption } from "../comparison-form";

type Gap = { requirement: string; reason: string; nextStep: string };
type Match = {
  resume: { id: string; fileName: string };
  job: { id: string; title: string; source: string };
  score: number | null;
  components: { required: { matched: number; total: number; requirements: { name: string; status: string }[] } };
  gaps: { category: string; items: Gap[] }[];
};
type JobResult = { result: Match; location: string | null; workMode: string | null; closingDate: string | null };
type VersionResult = { result: Match; tied: boolean; readiness: number | null; createdAt: string };
type Suggestion = { kind: "summary" | "bullet"; factId: string; original: string; text: string };
type Decision = "pending" | "accepted" | "rejected";
const decisionLabels = {
  pending: { label: "Pending", Icon: Clock3 },
  accepted: { label: "Accepted", Icon: Check },
  rejected: { label: "Rejected", Icon: X },
};
type Selection = { resumeId: string; jobId: string; jobSource: string };

function compareLink({ resume, job }: Match) {
  return `/compare?${new URLSearchParams({ resumeId: resume.id, jobId: job.id, jobSource: job.source })}`;
}

async function api<T>(path: string, data?: object): Promise<T> {
  const response = await fetch(`/api/${path}`, data === undefined ? undefined : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  if (response.status === 401) {
    expireSession();
    throw new Error("Sign in again to continue.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) throw new Error(response.status < 500 && typeof body?.message === "string" ? body.message : "The request failed. Try again.");
  return body as T;
}

function MatchDetails({ result }: { result: Match }) {
  const { matched, total, requirements } = result.components.required;
  return <>
    <p className="text-lg font-semibold">{result.score === null ? "Insufficient requirements" : `Job Match Score: ${result.score}%`}</p>
    <p>Required skills evidenced: {matched} of {total}</p>
    {requirements.some(({ status }) => status === "matched") &&
      <p>Matched: {requirements.filter(({ status }) => status === "matched").map(({ name }) => name).join(", ")}</p>}
    <ul className="my-2 list-disc pl-5">
      {result.gaps.flatMap(({ items }) => items).slice(0, 3).map(({ requirement, reason }) =>
        <li key={`${requirement}:${reason}`}>{requirement} · {reason}</li>)}
    </ul>
    <Link className={linkClass} href={compareLink(result)}>Open Compare</Link>
  </>;
}

export function Tailoring({ selection }: { selection: Selection }) {
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState("");
  const [suggestions, setSuggestions] = useState<(Suggestion & { decision: Decision })[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [saved, setSaved] = useState("");
  const [rerun, setRerun] = useState<{ delta: number | null; changes: { id: string; kind: string; requirement: string; explanation: string }[] }>();
  const { resumeId, jobId, jobSource } = selection;
  const path = `resumes/${resumeId}/analysis`;

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Try again."); }
    finally { setPending(false); }
  }

  const accepted = suggestions.filter(({ decision }) => decision === "accepted");
  const acceptedText = accepted.map(({ text }) => text.trim()).filter(Boolean).join("\n\n");

  function decide(index: number, decision: Decision) {
    setSuggestions((items) => items.map((item, position) => position === index ? { ...item, decision } : item));
    setAnnouncement(`Suggestion ${index + 1} ${decision}.`);
  }

  return <section className="mt-5 rounded-xl border border-border p-4" aria-labelledby="tailoring-title">
    <h2 id="tailoring-title" className="text-xl font-semibold">Tailor this resume for the job</h2>
    <KeywordReview selection={selection} />
    <SkillsOptimizerPanel selection={selection} />
    <label className="my-3 block">
      <input type="checkbox" className="mr-2" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
      I agree to send relevant job requirements and reviewed skills, project and work facts to the configured AI provider.
    </label>
    <button className={buttonClass} type="button" disabled={!consent || pending} onClick={() => void run(async () => {
      const { provider } = await api<{ provider: string }>(path);
      if (provider === "disabled") throw new Error("The AI provider is disabled.");
      const result = await api<{ revision: string; suggestions: Suggestion[]; gaps: { items: Gap[] }[] }>(
        `${path}/tailoring`, { jobId, jobSource, provider, consent },
      );
      setRevision(result.revision);
      setSuggestions(result.suggestions.map((item) => ({ ...item, decision: "pending" })));
      setGaps(result.gaps.flatMap(({ items }) => items));
      setAnnouncement(`${result.suggestions.length} draft suggestions available for review.`);
      setSaved("");
      setRerun(undefined);
    })}>Generate draft</button>
    {gaps.length > 0 && <p className="mt-3">Top gap · {gaps[0].requirement}. {gaps[0].reason} {gaps[0].nextStep}</p>}
    <p role="status" className="sr-only">{announcement}</p>
    {suggestions.length > 0 && <div className="mt-3 flex flex-wrap gap-2">
      {!saved && <>
        <Button variant="secondary" disabled={pending} onClick={() => {
          setSuggestions((items) => items.map((item) => ({ ...item, decision: "accepted" })));
          setAnnouncement("All suggestions accepted.");
        }}>Accept all suggestions</Button>
        <Button variant="ghost" disabled={pending} onClick={() => {
          setSuggestions((items) => items.map((item) => ({ ...item, decision: "pending" })));
          setAnnouncement("Decisions reset. All suggestions are pending.");
        }}>Reset decisions</Button>
      </>}
      <Button variant="secondary" disabled={!acceptedText} onClick={async () => {
        try {
          await navigator.clipboard.writeText(acceptedText);
          toast.success("Accepted wording copied.");
        } catch {
          toast.error("Could not copy. Select and copy the accepted wording from the preview.");
        }
      }}>Copy accepted wording</Button>
    </div>}
    {suggestions.map((item, index) => {
      const { label, Icon } = decisionLabels[item.decision];
      return <fieldset key={`${item.kind}:${item.factId}`} disabled={pending || Boolean(saved)} className="mt-3 rounded-lg border border-border p-3">
        <legend className="font-semibold">Suggestion {index + 1} · {item.kind === "summary" ? "Draft summary" : "Draft bullet"}</legend>
        <p className="flex items-center gap-2 text-sm font-semibold"><Icon aria-hidden="true" className="size-4" />{label}</p>
        <InlineDiff original={item.original} suggested={item.text} />
        {!saved && <>
          <label className="mt-3 block">Draft wording
            <textarea className={inputClass} value={item.text} maxLength={500} onChange={(event) =>
              setSuggestions((items) => items.map((suggestion, i) => i === index ? { ...suggestion, text: event.target.value } : suggestion))} />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" aria-pressed={item.decision === "accepted"} onClick={() => decide(index, "accepted")}>Accept</Button>
            <Button variant="ghost" aria-pressed={item.decision === "rejected"} onClick={() => decide(index, "rejected")}>Reject</Button>
          </div>
        </>}
      </fieldset>;
    })}
    {acceptedText && <details className="mt-3">
      <summary className="cursor-pointer font-semibold">Preview accepted wording</summary>
      <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm">{acceptedText}</p>
    </details>}
    {suggestions.length > 0 && !saved && <button className={`${buttonClass} mt-3`} type="button"
      disabled={pending || !accepted.length || accepted.some((item) => !item.text.trim())}
      onClick={() => void run(async () => {
        const { id } = await api<{ id: string }>(`${path}/tailoring/save`, {
          jobId, jobSource, revision,
          suggestions: accepted.map(({ kind, factId, text }) => ({ kind, factId, text })),
        });
        setSaved(id);
        toast.success("Draft profile saved.");
      })}>Save draft profile revision</button>}
    {saved && <div className="mt-3 flex flex-wrap items-center gap-3">
      <p role="status">Saved candidate-approved draft.</p>
      <Link className={linkClass} href={`/resumes?resumeId=${saved}`}>Open draft profile</Link>
      <button type="button" className={buttonClass} disabled={pending} onClick={() => void run(async () =>
        setRerun(await api("compare-versions", { beforeId: resumeId, afterId: saved, jobId, jobSource })),
      )}>Rerun Job Match</button>
    </div>}
    {rerun && <div className="mt-3" role="status">
      <p>{rerun.delta === null ? "Insufficient requirements" : `Score change: ${rerun.delta} percentage points`}</p>
      {rerun.changes.filter(({ kind }) => ["new", "lost", "coverage"].includes(kind)).length === 0 && <p>No scored requirements changed.</p>}
      {rerun.changes.filter(({ kind }) => ["new", "lost", "coverage"].includes(kind)).map((change) =>
        <p key={change.id}>{change.requirement} · {change.explanation}</p>)}
    </div>}
    {pending && <p role="status">Working…</p>}
    {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
  </section>;
}

export function ComparisonWorkspace({ resumes, jobs, samples, campusJobs, initial }: {
  resumes: ResumeOption[]; jobs: JobOption[]; samples: JobOption[]; campusJobs: CampusJobOption[];
  initial: { resumeId?: string; jobId?: string; jobSource?: string; mode?: string };
}) {
  const [mode, setMode] = useState(initial.mode === "versions" ? "versions" : "jobs");
  const [resumeId, setResume] = useState(resumes.find(({ id }) => id === initial.resumeId)?.id ?? "");
  const [jobIds, setJobIds] = useState([campusJobs.find(({ id }) => id === initial.jobId)?.id ?? "", "", ""]);
  const [job, setJob] = useState(initial.jobSource && initial.jobId ? `${initial.jobSource}:${initial.jobId}` : "");
  const [versions, setVersions] = useState<string[]>(resumeId ? [resumeId] : []);
  const [shortlist, setShortlist] = useState<JobResult[]>([]);
  const [ranking, setRanking] = useState<VersionResult[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function choose(result: Match) {
    setJob(`${result.job.source}:${result.job.id}`);
    setSelection({ resumeId: result.resume.id, jobId: result.job.id, jobSource: result.job.source });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setSelection(null);
    setShortlist([]);
    setRanking([]);
    try {
      if (mode === "jobs") setShortlist(await api("compare-jobs", { resumeId, jobIds: jobIds.filter(Boolean) }));
      else {
        const [jobSource, jobId] = job.split(":");
        setRanking(await api("rank-resumes", { resumeIds: versions, jobSource, jobId }));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Try again.");
    } finally {
      setPending(false);
    }
  }

  const versionLabel = ({ fileName, createdAt, sourceResumeId }: ResumeOption) => `${fileName}${sourceResumeId ? " · Draft profile revision" : ""} · ${new Date(createdAt).toLocaleString("en-IN", { timeZone: "UTC" })} UTC`;
  return <div className="mt-4">
    {!resumes.length && <EmptyState message="Review a resume to compare jobs or tailor a draft." action={{ label: "Review a resume", href: "/resumes" }} />}
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={pending} className="space-y-3">
        <label className="block font-semibold">Comparison mode
          <select className={inputClass} value={mode} onChange={(event) => {
            setMode(event.target.value);
            setRanking([]);
            setShortlist([]);
            setSelection(null);
            setError("");
          }}>
            <option value="jobs">Compare live jobs</option>
            <option value="versions">Rank resume versions</option>
          </select>
        </label>
        {mode === "jobs" ? <>
          <label className="block">Reviewed resume
            <select required className={inputClass} value={resumeId} onChange={(event) => setResume(event.target.value)}>
              <option value="">Choose a resume</option>
              {resumes.map((resume) => <option key={resume.id} value={resume.id}>{versionLabel(resume)}</option>)}
            </select>
          </label>
          {jobIds.map((id, index) => <label key={index} className="block">Live job {index + 1}{index === 2 ? " (optional)" : ""}
            <select required={index < 2} className={inputClass} value={id} onChange={(event) =>
              setJobIds((items) => items.map((item, i) => i === index ? event.target.value : item))}>
              <option value="">Choose a job</option>
              {campusJobs.filter((listing) => listing.id === id || !jobIds.includes(listing.id)).map((listing) =>
                <option key={listing.id} value={listing.id}>{listing.title} · {listing.cell?.name ?? listing.provider}</option>)}
            </select>
          </label>)}
          {campusJobs.length < 2 && <p>At least two available live listings are needed. <Link className={linkClass} href="/placement#live-jobs">Browse Live Jobs</Link>.</p>}
        </> : <>
          <label className="block">Job
            <select required className={inputClass} value={job} onChange={(event) => setJob(event.target.value)}>
              <option value="">Choose a job</option>
              {([["campus", campusJobs], ["private", jobs], ["sample", samples]] as const).map(([source, listings]) =>
                <optgroup key={source} label={source === "campus" ? "Live jobs" : source === "private" ? "Private jobs" : "Practice jobs"}>
                  {listings.map(({ id, title }) => <option key={id} value={`${source}:${id}`}>{title}</option>)}
                </optgroup>)}
            </select>
          </label>
          <fieldset><legend>Select 2–20 reviewed versions</legend>
            {resumes.map((resume) => <label key={resume.id} className="block py-1">
              <input type="checkbox" className="mr-2" checked={versions.includes(resume.id)}
                disabled={versions.length >= 20 && !versions.includes(resume.id)} onChange={(event) =>
                  setVersions((items) => event.target.checked ? [...items, resume.id] : items.filter((id) => id !== resume.id))} />
              {versionLabel(resume)}
            </label>)}
          </fieldset>
        </>}
      </fieldset>
      <button className={buttonClass} disabled={pending || (mode === "jobs" ? campusJobs.length < 2 || !resumes.length : versions.length < 2)}>
        {pending ? "Comparing…" : mode === "jobs" ? "Compare jobs" : "Rank versions"}
      </button>
      {mode === "versions" && job && resumeId && <button className={`${buttonClass} ml-2`} type="button" onClick={() => {
        const [jobSource, jobId] = job.split(":");
        setSelection({ resumeId, jobSource, jobId });
      }}>Tailor selected resume</button>}
    </form>
    {error && <p className="mt-3 text-danger" role="alert">{error}</p>}
    <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {shortlist.map(({ result, location, workMode, closingDate }) => <article key={result.job.id} className="min-w-0 rounded-xl border border-border p-4">
        <h2 className="text-xl font-semibold">{result.job.title}</h2>
        <p>{location ?? "Location unspecified"} · {workMode ?? "Work mode unspecified"}</p>
        {closingDate && <p>Closes {closingDate.slice(0, 10)} UTC</p>}
        <MatchDetails result={result} />
        <button className={`${buttonClass} mt-2 block`} type="button" onClick={() => {
          setJob(`${result.job.source}:${result.job.id}`);
          setVersions([result.resume.id]);
          setMode("versions");
          setShortlist([]);
        }}>Choose {result.job.title}</button>
      </article>)}
      {ranking.map(({ result, tied, readiness, createdAt }, index) => <article key={result.resume.id} className="min-w-0 rounded-xl border border-border p-4">
        <h2 className="break-words text-xl font-semibold">{result.resume.fileName}</h2>
        <p>{new Date(createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC</p>
        <p>{index === 0 && result.score !== null ? "Top-scoring version" : ""}{tied ? " · Tied score" : ""}</p>
        <MatchDetails result={result} />
        <p>ATS Readiness diagnostic: {readiness === null ? "Unavailable" : `${readiness}%`}</p>
        <button className={`${buttonClass} mt-2 block`} type="button" onClick={() => choose(result)}>Tailor this version</button>
      </article>)}
    </div>
    {selection && <Tailoring key={`${selection.resumeId}:${selection.jobId}`} selection={selection} />}
  </div>;
}
