"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, inputClass, linkClass, readError } from "../../components/form-feedback";
import { AnalysisPanel } from "./analysis-panel";
import { ReadabilityPanel } from "./readability-panel";
import { ReadinessComparison } from "./readiness-comparison";
import type { Readiness } from "./readability-panel";

export type ResumeMetadata = { id: string; fileName: string; fileSize: number; createdAt: string; sourceResumeId?: string | null };
export type ResumeDetail = ResumeMetadata & { extractedText: string; readiness: Readiness; tailoring?: { jobTitle: string; suggestions: { kind: string; original: string; text: string }[] } | null };
type Operation = "upload" | "preview" | "delete";

const maxFileSize = 5 * 1024 * 1024;
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const size = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

export function ResumeLibrary({ initialResumes, initialPreview = null }: {
  initialResumes: ResumeMetadata[]; initialPreview?: ResumeDetail | null;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [resumes, setResumes] = useState(initialResumes);
  const [preview, setPreview] = useState<ResumeDetail | null>(initialPreview);
  const [confirmation, setConfirmation] = useState<ResumeMetadata | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(operation: Operation, action: () => Promise<void>) {
    setOperation(operation);
    setError("");
    setNotice("");
    try {
      await action();
    } catch {
      setError("The request could not be completed. Try again.");
    } finally {
      setOperation(null);
    }
  }

  async function checkResponse(response: Response): Promise<boolean> {
    if (response.status === 401) {
      router.replace("/login");
      return false;
    }
    if (!response.ok) {
      const { message } = await readError(response);
      setError(response.status === 413 ? "Choose a PDF no larger than 5 MiB." : message);
      return false;
    }
    return true;
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!file) return;
    if (file.size > maxFileSize) {
      setNotice("");
      setError("Choose a PDF no larger than 5 MiB.");
      return;
    }

    await run("upload", async () => {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/resumes", { method: "POST", body });
      if (!await checkResponse(response)) return;

      const resume: ResumeMetadata = await response.json();
      setResumes((current) => [resume, ...current]);
      if (fileInput.current) fileInput.current.value = "";
      setNotice("Resume uploaded.");
    });
  }

  async function open(id: string) {
    await run("preview", async () => {
      const response = await fetch(`/api/resumes/${id}`, { cache: "no-store" });
      if (await checkResponse(response)) setPreview(await response.json());
    });
  }

  async function remove(id: string) {
    await run("delete", async () => {
      const response = await fetch(`/api/resumes/${id}`, { method: "DELETE" });
      if (!await checkResponse(response)) return;

      setResumes((current) => current.filter((resume) => resume.id !== id));
      setPreview((current) => current?.id === id ? null : current);
      setConfirmation(null);
      setNotice("Resume deleted.");
    });
  }

  const busy = operation !== null;
  return (
    <>
      <form onSubmit={upload} aria-busy={operation === "upload"} className="space-y-3">
        <div>
          <label htmlFor="resume-file" className="font-medium">Resume PDF</label>
          <input id="resume-file" type="file" accept=".pdf,application/pdf" required
            disabled={busy || Boolean(confirmation)} ref={fileInput} className={inputClass} aria-describedby="resume-file-hint" />
          <p id="resume-file-hint" className="mt-1 text-sm text-ink-muted">Use a text-based PDF up to 5 MiB.</p>
        </div>
        <button type="submit" className={buttonClass} disabled={busy || Boolean(confirmation)}>
          {operation === "upload" ? "Uploading and extracting…" : "Upload PDF"}
        </button>
      </form>

      <div aria-live="polite" className="mt-4 text-sm font-medium text-link">
        {operation === "preview" ? "Loading preview…" : notice}
      </div>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-danger">{error}</p>}

      <section aria-labelledby="resume-library-title" className="mt-8">
        <h2 id="resume-library-title" className="text-xl font-semibold">Uploaded resumes</h2>
        {resumes.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">No resumes uploaded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {resumes.map((resume) => (
              <li key={resume.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="wrap-anywhere font-medium">{resume.fileName}{resume.sourceResumeId ? " · Draft profile revision" : ""}</p>
                  <p className="text-sm text-ink-muted">
                    {date.format(new Date(resume.createdAt))} · {size.format(resume.fileSize / 1024)} KiB
                  </p>
                </div>
                <button type="button" className={linkClass} disabled={busy || Boolean(confirmation)}
                  aria-label={`Preview ${resume.fileName}`} onClick={() => void open(resume.id)}>Preview</button>
                <button type="button" className="font-medium text-danger hover:underline"
                  disabled={busy || Boolean(confirmation)} aria-label={`Delete ${resume.fileName}`}
                  onClick={() => setConfirmation(resume)}>Delete</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirmation && (
        <section aria-labelledby="delete-resume-title" className="mt-4 rounded-lg border border-danger bg-danger-surface p-4">
          <h2 id="delete-resume-title" className="wrap-anywhere font-semibold">Delete {confirmation.fileName}?</h2>
          <p className="mt-1 text-sm text-ink-muted">This permanently removes the saved resume text, its tailored drafts, and associated reports.</p>
          <div className="mt-3 flex gap-4">
            <button type="button" className="rounded-lg bg-danger px-3 py-2 font-semibold text-on-danger disabled:opacity-60"
              disabled={busy} onClick={() => void remove(confirmation.id)}>
              {operation === "delete" ? "Deleting…" : "Delete resume"}
            </button>
            <button type="button" className={linkClass} disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button>
          </div>
        </section>
      )}

      <ReadinessComparison resumes={resumes} />
      {preview && (
        <section aria-labelledby="resume-preview-title" className="mt-6">
          <h2 id="resume-preview-title" className="wrap-anywhere text-xl font-semibold">Preview of {preview.fileName}</h2>
          <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-surface-muted p-4 text-sm whitespace-pre-wrap wrap-anywhere">
            {preview.extractedText}
          </pre>
          {preview.tailoring && <section className="mt-4 rounded-xl border border-border p-4">
            <h3 className="font-semibold">Candidate-approved draft profile revision</h3>
            <p>Tailored for {preview.tailoring.jobTitle}. Job Match uses the reviewed profile evidence below.</p>
            {preview.tailoring.suggestions.map(({ kind, text, original }, index) => <div key={index} className="mt-3">
              <p className="font-semibold">{kind === "summary" ? "Summary" : "Bullet"}</p>
              <p>{text}</p>
              <p className="text-sm text-ink-muted">Original fact · {original}</p>
            </div>)}
          </section>}
          <ReadabilityPanel readiness={preview.readiness} />
          <div id="resume-analysis"><AnalysisPanel key={preview.id} resumeId={preview.id} /></div>
        </section>
      )}
    </>
  );
}
