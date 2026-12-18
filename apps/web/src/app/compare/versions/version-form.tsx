"use client";

import { expireSession } from "../../../lib/session-feedback";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, inputClass, linkClass, readError } from "../../../components/form-feedback";
import { MatchResultView } from "../../../components/match-result";
import type { MatchResult } from "../../../components/match-result";
import type { CampusJobOption, JobOption, ResumeOption } from "../comparison-form";

type Change = {
  id: string;
  requirement: string;
  category: "required" | "preferred" | "experience";
  kind: "new" | "lost" | "coverage" | "wording" | "unchanged";
  remaining: boolean;
  explanation: string;
};
type Version = { result: MatchResult; uploadedAt: string };
type Comparison = { before: Version; after: Version; delta: number | null; changes: Change[] };
type Missing = { id: string; side: string };

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
const categories = { required: "Required skill", preferred: "Preferred skill", experience: "Experience" };

function Changes({ comparison }: { comparison: Comparison }) {
  const { before, after, delta, changes } = comparison;
  const groups = [
    ["Newly evidenced requirements", changes.filter(({ kind }) => kind === "new")],
    ["Requirements that lost evidence", changes.filter(({ kind }) => kind === "lost")],
    ["Experience coverage changes", changes.filter(({ kind }) => kind === "coverage")],
    ["Remaining gaps", changes.filter(({ remaining }) => remaining)],
    ["Evidence changes with the same coverage", changes.filter(({ kind }) => kind === "wording")],
  ] as const;

  return (
    <section aria-label="Version comparison" className="mt-7 space-y-5 border-t border-border pt-5">
      <div>
        <h2 className="text-xl font-semibold">Score change</h2>
        <p className="mt-2 text-lg font-semibold">
          {delta === null ? before.result.message : delta === 0 ? "Equal displayed scores · 0 percentage points"
            : `${delta > 0 ? "Improvement · +" : "Decline · "}${delta} percentage points`}
        </p>
        {delta !== null && (
          <dl className="mt-3 space-y-1 text-sm">
            <div><dt className="inline font-medium">Required skill coverage </dt><dd className="inline">{before.result.components.required.matched} of {before.result.components.required.total} → {after.result.components.required.matched} of {after.result.components.required.total}</dd></div>
            {(["required", "preferred", "experience"] as const).map((key) => {
              const earlier = before.result.components[key];
              const later = after.result.components[key];
              if (earlier.coverage === null) return null;
              return <div key={key}><dt className="inline font-medium">{categories[key]} base points </dt><dd className="inline">{earlier.rawPoints} → {later.rawPoints}</dd></div>;
            })}
          </dl>
        )}
      </div>
      {delta !== null && (
        <div className="space-y-3">
          {groups.every(([, entries]) => !entries.length) && <p>Both resumes show the same evidence coverage.</p>}
          {groups.map(([heading, entries]) => entries.length > 0 && (
            <section key={heading} aria-label={heading} className="rounded-lg border border-border p-3">
              <h3 className="font-semibold">{heading}</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {entries.map(({ id, requirement, category, explanation }) => (
                  <li key={id}>
                    <p className="font-medium">{requirement} · {categories[category]}</p>
                    <p>{explanation}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {([["Before", before], ["After", after]] as const).map(([label, version]) => (
          <section key={label} aria-label={label} className="min-w-0 wrap-anywhere rounded-lg border border-border p-3">
            <h3 className="text-xl font-semibold">{label}</h3>
            <time className="text-sm text-ink-muted" dateTime={version.uploadedAt}>{date.format(new Date(version.uploadedAt))} UTC</time>
            <MatchResultView result={version.result} />
          </section>
        ))}
      </div>
    </section>
  );
}

export function VersionForm({ resumes, jobs, samples, campusJobs, initial }: {
  resumes: ResumeOption[]; jobs: JobOption[]; samples: JobOption[]; campusJobs: CampusJobOption[]; initial?: { before?: string; after?: string };
}) {
  const [beforeId, setBeforeId] = useState(resumes.find(({ id }) => id === initial?.before)?.id ?? "");
  const [afterId, setAfterId] = useState(resumes.find(({ id }) => id === initial?.after)?.id ?? "");
  const [job, setJob] = useState("");
  const [pending, setPending] = useState(false);
  const [missing, setMissing] = useState<Missing[]>([]);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Comparison | null>(null);

  function changed(set: (value: string) => void, value: string) {
    set(value);
    setResult(null);
    setMissing([]);
    setError("");
  }

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResult(null);
    setMissing([]);
    setError("");
    const [jobSource, jobId] = job.split(":");
    try {
      const response = await fetch("/api/compare-versions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ beforeId, afterId, jobSource, jobId }),
      });
      if (response.status === 401) expireSession();
      else if (response.status === 422) {
        const data = await response.json();
        if (data.code === "resume_profile_missing") setMissing(data.missing);
        else setError("These versions could not be compared. Review the resume profiles.");
      } else if (!response.ok) setError((await readError(response)).message);
      else setResult(await response.json());
    } catch {
      setError("The comparison could not be completed. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (resumes.length < 2) return <p className="mt-4">Upload two separate resumes to compare them. <Link className={linkClass} href="/resumes">Open Resumes</Link></p>;

  return (
    <>
      <form onSubmit={compare} aria-busy={pending} className="mt-4">
        <fieldset className="grid gap-4 sm:grid-cols-2" disabled={pending}>
          {([
            ["Before resume", "version-before", beforeId, setBeforeId, afterId],
            ["After resume", "version-after", afterId, setAfterId, beforeId],
          ] as const).map(([label, field, value, set, other]) => (
            <div key={field}>
              <label htmlFor={field} className="font-medium">{label}</label>
              <select id={field} className={inputClass} value={value} onChange={(event) => changed(set, event.target.value)} required>
                <option value="">Select a resume</option>
                {resumes.map(({ id, fileName, createdAt }) => (
                  <option key={id} value={id} disabled={id === other}>{fileName} · {date.format(new Date(createdAt))} UTC</option>
                ))}
              </select>
            </div>
          ))}
          <div>
            <label htmlFor="version-job" className="font-medium">Job</label>
            <select id="version-job" className={inputClass} value={job} onChange={(event) => changed(setJob, event.target.value)} required>
              <option value="">Select a job</option>
              {jobs.length > 0 && <optgroup label="Private jobs">
                {jobs.map(({ id, title, practice }) => <option key={id} value={`private:${id}`}>{title}{practice && " · Practice copy"}</option>)}
              </optgroup>}
              {samples.length > 0 && <optgroup label="Practice examples">
                {samples.map(({ id, title }) => <option key={id} value={`sample:${id}`}>{title}</option>)}
              </optgroup>}
              {campusJobs.length > 0 && <optgroup label="Live jobs">
                {campusJobs.map(({ id, title, cell, provider }) => <option key={id} value={`campus:${id}`}>{title} · {cell?.name ?? provider}</option>)}
              </optgroup>}
            </select>
          </div>
        </fieldset>
        <button type="submit" className={`${buttonClass} mt-4`} disabled={pending || !beforeId || !afterId || beforeId === afterId || !job}>
          {pending ? "Comparing…" : "Compare versions"}
        </button>
      </form>
      {error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
      {!!missing.length && (
        <ul className="mt-4 space-y-2" role="status">
          {missing.map(({ id, side }) => <li key={id}>{side} needs a reviewed profile. <Link className={linkClass} href={`/resumes?resumeId=${id}#resume-analysis`}>Open {side} analysis</Link></li>)}
        </ul>
      )}
      {result && <Changes comparison={result} />}
    </>
  );
}
