"use client";

import { useState, type FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Select } from "../../components/ui/select";
import { candidateApi } from "../../lib/candidate-api";

type Option = { id: string; title: string };
type Result = {
  currentLevel: string; nextRole: string;
  covered: { requirement: string; name: string; excerpt: string | null }[];
  skillsToAdd: { skill: string; priority: string }[];
  milestones: { week: number; skill: string; task: string; date: string }[];
};

export function ProgressionPanel({ jobs, samples, campusJobs }: { jobs: Option[]; samples: Option[]; campusJobs: Option[] }) {
  const [resumes, setResumes] = useState<{ id: string; fileName: string }[]>();
  const [resumeId, setResumeId] = useState("");
  const [job, setJob] = useState("");
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const jobsBySource = [
    { group: "Private jobs", source: "private", options: jobs },
    { group: "Practice jobs", source: "sample", options: samples },
    { group: "Live jobs", source: "campus", options: campusJobs },
  ];

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Career progression could not be loaded.");
    } finally {
      setBusy(false);
    }
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [jobSource, jobId] = job.split(":");
    setResult(undefined);
    void run(async () => setResult(await candidateApi<Result>("/career/progression", "POST", { resumeId, jobId, jobSource })));
  }

  return <section aria-labelledby="progression-heading" className="mt-6 space-y-3 rounded-xl border border-border bg-surface p-4">
    <h2 id="progression-heading" className="text-lg font-semibold">Career progression</h2>
    <p>Compare your reviewed skills with a target job to plan what to practice. Skill coverage cannot establish seniority.</p>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {!resumes ? <Button variant="secondary" loading={busy} onClick={() => void run(async () => {
      const data = await candidateApi<{ resumes: { id: string; fileName: string }[] }>("/career");
      setResumes(data.resumes);
    })}>Choose progression inputs</Button> : resumes.length === 0 ? <p>Insufficient evidence. Review a resume to get started.</p>
      : jobsBySource.every(({ options }) => options.length === 0) ? <p>Add a job description with requirements to set a target role.</p>
        : <form onSubmit={generate} className="space-y-3">
          <Field label="Reviewed resume"><Select required disabled={busy} value={resumeId} onChange={(event) => { setResumeId(event.target.value); setResult(undefined); }}>
            <option value="">Choose a resume</option>
            {resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.fileName}</option>)}
          </Select></Field>
          <Field label="Target job"><Select required disabled={busy} value={job} onChange={(event) => { setJob(event.target.value); setResult(undefined); }}>
            <option value="">Choose a target job</option>
            {jobsBySource.filter(({ options }) => options.length).map(({ group, source, options }) =>
              <optgroup key={source} label={group}>
                {options.map((option) => <option key={option.id} value={`${source}:${option.id}`}>{option.title}</option>)}
              </optgroup>)}
          </Select></Field>
          <Button type="submit" loading={busy}>Build progression</Button>
        </form>}
    {result && <div aria-live="polite" className="space-y-2 break-words">
      <p><strong>Current level based on skills:</strong> {result.currentLevel}</p>
      <p><strong>Next role selected:</strong> {result.nextRole}</p>
      {!!result.covered.length && <><h3 className="font-semibold">Supporting evidence</h3><ul className="list-disc ps-5">
        {result.covered.map(({ requirement, name, excerpt }) => <li key={requirement}>{requirement} — {excerpt ?? `Candidate-reviewed skill: ${name}`}</li>)}
      </ul></>}
      {!!result.skillsToAdd.length && <><h3 className="font-semibold">Skills to practice</h3><ul className="list-disc ps-5">
        {result.skillsToAdd.map(({ skill, priority }) => <li key={skill}>{skill} ({priority})</li>)}
      </ul></>}
      {!!result.milestones.length && <><h3 className="font-semibold">Suggested milestones</h3><ol className="list-decimal ps-5">
        {result.milestones.map(({ week, task, date }) => <li key={week}>Week {week} — {task} Target date <time dateTime={date}>{date}</time>.</li>)}
      </ol></>}
    </div>}
  </section>;
}
