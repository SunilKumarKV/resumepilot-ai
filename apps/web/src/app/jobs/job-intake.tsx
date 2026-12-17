"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { candidateApi } from "../../lib/candidate-api";
import { expireSession } from "../../lib/session-feedback";
import { linkClass, readError } from "../../components/form-feedback";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";

export const reviewLabels = {
  experience: "Experience wording and alternatives",
  education: "Education requirements",
  responsibilities: "Responsibilities",
  industry: "Industry or domain",
  keywords: "Keywords",
} as const;
export type ReviewedRequirements = Record<keyof typeof reviewLabels, string>;
type FactField = keyof typeof reviewLabels | "title" | "requiredSkills" | "preferredSkills";

export type JobDraft = {
  facts: { field: FactField; value: string; excerpt: string; needsReview: boolean }[];
  title: string;
  requiredSkills: string[];
  preferredSkills: string[];
  minimumExperienceYears: number | null;
  experienceNote: string;
  requirements: ReviewedRequirements;
};

export function JobEvidence({ draft, field }: { draft: JobDraft | null; field: FactField }) {
  if (!draft) return null;
  const evidence = draft.facts.filter((fact) => fact.field === field);
  if (!evidence.length) return <p className="mt-1 text-sm text-ink-muted">No supported excerpt found. Review the source before adding information.</p>;
  return <details className="mt-2 text-sm text-ink-muted" open>
    <summary className="cursor-pointer font-medium">Source evidence</summary>
    <ul className="mt-1 list-disc space-y-1 pl-5">{evidence.map(({ value, excerpt, needsReview }) =>
      <li key={value} className="wrap-anywhere"><strong>{value}</strong> — <q>{excerpt}</q>{needsReview && <span className="ml-2 font-medium text-warning">Review needed</span>}</li>)}</ul>
  </details>;
}

export function JobIntake({ description, onDocument, onAnalysis, onBusyChange }: {
  description: string;
  onDocument: (text: string) => void;
  onAnalysis: (draft: JobDraft) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const group = useId();
  const [mode, setMode] = useState<"paste" | "upload">("paste");
  const [file, setFile] = useState<File>();
  const [provider, setProvider] = useState<"fake" | "gemini" | "disabled" | "unavailable">();
  const [consent, setConsent] = useState(false);
  const [operation, setOperation] = useState<"extract" | "analyze">();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void candidateApi<{ provider: typeof provider }>("/jobs/intake").then(
      ({ provider }) => { if (active) setProvider(provider); },
      () => { if (active) setProvider("unavailable"); },
    );
    return () => { active = false; };
  }, []);

  async function run(kind: "extract" | "analyze", action: () => Promise<void>) {
    setOperation(kind);
    onBusyChange(true);
    setError("");
    setNotice("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Try again."); }
    finally { setOperation(undefined); onBusyChange(false); }
  }

  function extract() {
    if (!file) return;
    if (!/\.(?:pdf|docx)$/iu.test(file.name) || !file.size || file.size > 5 * 1024 * 1024) {
      setError("Choose one non-empty PDF or DOCX up to 5 MiB.");
      return;
    }
    void run("extract", async () => {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/jobs/extract-document", { method: "POST", body, cache: "no-store" });
      if (response.status === 401) expireSession();
      if (!response.ok) throw new Error((await readError(response)).message);
      const result = await response.json() as { description: string };
      onDocument(result.description);
      setNotice("Text extracted. Review the preview before analyzing.");
    });
  }

  function analyze() {
    void run("analyze", async () => {
      const draft = await candidateApi<JobDraft>("/jobs/analyze", "POST", { description, consent, provider });
      onAnalysis(draft);
      const message = draft.facts.length ? "Draft ready for review. Check the evidence before saving." :
        "No supported requirements found. You can enter them manually.";
      setNotice(message);
      toast.success(message);
    });
  }

  return <div className="mt-3 space-y-3 rounded-lg border border-border p-3">
    <fieldset disabled={Boolean(operation)} className="flex flex-wrap gap-3">
      <legend className="mb-2 font-medium">Job description source</legend>
      <label className="flex items-center gap-2"><input type="radio" name={group} checked={mode === "paste"} onChange={() => setMode("paste")} />Paste Text</label>
      <label className="flex items-center gap-2"><input type="radio" name={group} checked={mode === "upload"} onChange={() => setMode("upload")} />Upload Document</label>
    </fieldset>
    {mode === "upload" && <div className="space-y-2">
      <Field label="Job description document" hint="PDF or DOCX up to 5 MiB. Extracting replaces the text preview only.">
        <Input type="file" disabled={Boolean(operation)} accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(event) => setFile(event.target.files?.[0])} />
      </Field>
      {file && <p className="text-sm wrap-anywhere">Selected file · {file.name}</p>}
      <Button variant="secondary" loading={operation === "extract"} disabled={!file || Boolean(operation)} onClick={extract}>Extract document text</Button>
    </div>}
    {!provider ? <p role="status" className="text-sm text-ink-muted">Checking analysis availability…</p> :
      provider === "disabled" || provider === "unavailable" ? <p className="text-sm text-ink-muted">AI analysis is unavailable. You can enter the requirements manually.</p> :
        <div className="space-y-2">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={consent} disabled={Boolean(operation)}
              onChange={(event) => setConsent(event.target.checked)} />
            {provider === "gemini" ? "Send only the job description text to Gemini for analysis." : "Analyze with the local demo provider. This sends no text to an external provider."}
          </label>
          <a className={linkClass} href="/data-privacy">AI data use</a>
          <Button variant="secondary" loading={operation === "analyze"} disabled={!description.trim() || !consent || Boolean(operation)}
            onClick={analyze}>Analyze Job Description</Button>
        </div>}
    {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </div>;
}
