"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { candidateApi } from "../../lib/candidate-api";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";
import { EmptyState } from "../../components/ui/empty-state";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";
import { Select } from "../../components/ui/select";
import { Textarea } from "../../components/ui/textarea";
import { linkClass } from "../../components/form-feedback";
import type { comparisonOptions } from "../compare/comparison-options";

export type Letter = { id: string; title: string; body: string };

export function Letters({ options, initial }: { options: NonNullable<Awaited<ReturnType<typeof comparisonOptions>>>; initial: Letter[] }) {
  const [letters, setLetters] = useState(initial);
  const [selected, setSelected] = useState<Letter>();
  const [body, setBody] = useState("");
  const [job, setJob] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remove, setRemove] = useState<Letter>();

  function open(letter: Letter) { setSelected(letter); setBody(letter.body); }
  async function run(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "The request failed. Try again."); }
    finally { setBusy(false); }
  }
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const resumeId = String(values.get("resume"));
    const [jobSource, jobId] = job.split(":");
    await run(async () => {
      const { provider } = await candidateApi<{ provider: string }>(`/resumes/${resumeId}/analysis`);
      if (provider === "disabled") throw new Error("Cover letter generation is unavailable until an AI provider is configured.");
      const generated = await candidateApi<Letter>("/cover-letters", "POST", {
        resumeId, provider, consent: true, tone: values.get("tone"),
        job: job === "paste" ? { title: values.get("jobTitle"), description: values.get("description") } : { jobId, jobSource },
      });
      setLetters((items) => [generated, ...items]);
      open(generated);
      toast.success("Cover letter generated.");
    });
  }

  return <div className="grid gap-6 lg:grid-cols-2">
    <section aria-labelledby="generate-letter">
      <h2 id="generate-letter" className="text-lg font-semibold">Generate a letter</h2>
      {options.resumes.length ? <form className="mt-3" aria-busy={busy} onSubmit={(event) => void generate(event)}>
        <fieldset disabled={busy} className="space-y-3">
          <Field label="Resume"><Select name="resume" required defaultValue=""><option value="">Select a reviewed resume</option>
            {options.resumes.map(({ id, fileName }) => <option key={id} value={id}>{fileName}</option>)}</Select></Field>
          <Field label="Job"><Select value={job} required onChange={(event) => setJob(event.target.value)}>
            <option value="">Choose a job</option><option value="paste">Paste a job description</option>
            {(["private", "sample", "campus"] as const).filter((source) => options[source === "private" ? "jobs" : source === "sample" ? "samples" : "campusJobs"].length > 0).map((source) => <optgroup key={source} label={{ private: "Saved jobs", sample: "Sample jobs", campus: "Live jobs" }[source]}>
              {options[source === "private" ? "jobs" : source === "sample" ? "samples" : "campusJobs"].map(({ id, title }) =>
                <option value={`${source}:${id}`} key={id}>{title}</option>)}
            </optgroup>)}
          </Select></Field>
          {job === "paste" && <>
            <Field label="Job title"><Input required name="jobTitle" maxLength={120} /></Field>
            <Field label="Job description"><Textarea required name="description" maxLength={4000} rows={4} /></Field>
          </>}
          <Field label="Tone"><Select name="tone"><option value="professional">Professional</option><option value="concise">Concise</option><option value="warm">Warm</option></Select></Field>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" required />Allow the configured AI provider to receive selected resume facts and job requirements.</label>
          <Button type="submit" loading={busy}>Generate cover letter</Button>
        </fieldset>
      </form> : <EmptyState message="Upload and review a resume to generate a cover letter." action={{ href: "/resumes", label: "Open resumes" }} />}
      <h2 className="mt-6 text-lg font-semibold">Saved letters</h2>
      {!letters.length && <p className="mt-2 text-ink-muted">Generated letters will appear here.</p>}
      <ul className="mt-2 space-y-2">
        {letters.map((letter) => <li key={letter.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
          <button type="button" className={`${linkClass} wrap-anywhere`} onClick={() => open(letter)}>{letter.title}</button>
          <Button variant="ghost" size="sm" onClick={() => setRemove(letter)}>Delete<span className="sr-only"> {letter.title}</span></Button>
        </li>)}
      </ul>
    </section>
    <section aria-label="Cover letter preview" className="min-w-0 rounded-xl border border-border p-4">
      {selected ? <>
        <h2 className="text-lg font-semibold wrap-anywhere">{selected.title}</h2>
        <p className="my-3 font-medium text-warning">Review before sending. Check every claim and add your signature.</p>
        <Field label="Letter text"><Textarea rows={18} value={body} maxLength={10_000} onChange={(event) => setBody(event.target.value)} /></Field>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button disabled={busy || !body.trim() || body === selected.body} onClick={() => void run(async () => {
            const saved = await candidateApi<Letter>(`/cover-letters/${selected.id}`, "PATCH", { body });
            setLetters((items) => items.map((item) => item.id === saved.id ? saved : item));
            open(saved);
            toast.success("Letter saved.");
          })}>Save edits</Button>
          <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(body).then(
            () => toast.success("Letter copied."), () => toast.error("Copy is unavailable. Select the letter text to copy it."),
          )}>Copy</Button>
          {body === selected.body && <a href={`/api/cover-letters/${selected.id}/pdf`} className={linkClass}>Download PDF</a>}
        </div>
      </> : <p>Select a saved letter or generate one to review it here.</p>}
      {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
    </section>
    <Dialog open={Boolean(remove)} onOpenChange={(open) => { if (!open) setRemove(undefined); }} title="Delete cover letter?" description="This removes the saved letter.">
      <Button variant="danger" loading={busy} onClick={() => remove && void run(async () => {
        await candidateApi(`/cover-letters/${remove.id}`, "DELETE");
        setLetters((items) => items.filter((item) => item.id !== remove.id));
        if (selected?.id === remove.id) setSelected(undefined);
        setRemove(undefined);
        toast.success("Letter deleted.");
      })}>Delete letter</Button>
      {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
    </Dialog>
  </div>;
}
