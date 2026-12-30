"use client";

import type { ReactNode } from "react";
import { Dialog } from "../../components/ui/dialog";
import { isMobileWorkspace, MobileFilters, useSwipeAction, useTouchActivation } from "../../components/ui/mobile-controls";
import { transitionList, transitionSharedElement } from "../../lib/workspace-transition";

import { expireSession } from "../../lib/session-feedback";

import { useEffect, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { FileText, Ellipsis, Upload } from "lucide-react";
import { EmptyState } from "../../components/ui/empty-state";
import { ScoreRing } from "../../components/ui/score-ring";
import { Input } from "../../components/ui/input";
import { Select } from "../../components/ui/select";
import { parseResumeCardState, rememberResume, resumeCardSnapshot, subscribeResumeCards } from "../../lib/resume-card-state";
import { Button } from "../../components/ui/button";
import { uploadResume } from "../../lib/upload-resume";
import type { FormEvent } from "react";
import { linkClass, readError } from "../../components/form-feedback";
import { AnalysisPanel } from "./analysis-panel";
import { FormattingPanel } from "./formatting-panel";
import { ContactPreviewPanel } from "./contact-preview-panel";
import { ReadabilityPanel } from "./readability-panel";
import { ReadinessComparison } from "./readiness-comparison";
import type { Readiness } from "./readability-panel";

export type ResumeMetadata = { id: string; fileName: string; fileSize: number; format: "pdf" | "docx"; createdAt: string; sourceResumeId?: string | null; archivedAt?: string | null; builderDraft?: boolean };
export type ResumeDetail = ResumeMetadata & { extractedText: string; contactFields: { email: string | null; phone: string | null }; readiness: Readiness; tailoring?: { jobTitle: string; suggestions: { kind: string; original: string; text: string }[] } | null };
function SwipeResumeCard({ children, onActions }: { children: ReactNode; onActions: () => void }) {
  const swipe = useSwipeAction(onActions);
  return <li {...swipe} data-list-card="" className="min-w-0 space-y-3 rounded-xl border border-border bg-surface-muted p-4 max-md:touch-pan-y">
    {children}
  </li>;
}

type Operation = "upload" | "preview" | "archive";

const maxFileSize = 5 * 1024 * 1024;
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const size = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

export function ResumeLibrary({ initialResumes, initialPreview = null }: {
  initialResumes: ResumeMetadata[]; initialPreview?: ResumeDetail | null;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [resumes, setResumes] = useState(initialResumes);
  const [menuId, setMenuId] = useState("");
  const touchActivation = useTouchActivation();
  const [optimisticResumes, hideResume] = useOptimistic(resumes, (items, id: string) => items.filter((item) => item.id !== id));
  const [deleting, startDelete] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [showArchived, setShowArchived] = useState(Boolean(initialPreview?.archivedAt));
  const [archiveChecked, setArchiveChecked] = useState(showArchived);
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState("");
  const [sort, setSort] = useState<"recent" | "score" | "name">("recent");
  const cards = parseResumeCardState(useSyncExternalStore(subscribeResumeCards, resumeCardSnapshot, () => "{}"));
  useEffect(() => {
    if (initialPreview) rememberResume(initialPreview.id, { score: initialPreview.readiness.score });
  }, [initialPreview]);
  const [preview, setPreview] = useState<ResumeDetail | null>(initialPreview);
  const [confirmation, setConfirmation] = useState<ResumeMetadata | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [error, setError] = useState("");

  async function run(operation: Operation, action: () => Promise<void>) {
    setOperation(operation);
    setError("");
    try {
      await action();
    } catch {
      const message = operation === "upload" ? "Upload interrupted. Try again." : "The request could not be completed. Try again.";
      setError(message);
      if (operation !== "preview") toast.error(message);
    } finally {
      setOperation(null);
    }
  }

  async function checkResponse(response: Response, uploading = false): Promise<boolean> {
    if (response.status === 401) {
      expireSession();
      return false;
    }
    if (!response.ok) {
      const { message } = await readError(response);
      const feedback = response.status === 413 ? "Choose a PDF or DOCX no larger than 5 MiB." : message;
      setError(feedback);
      if (uploading) toast.error(feedback);
      return false;
    }
    return true;
  }

  function validateFile(selected?: File, count = 1) {
    if (!selected || count !== 1 || !/\.(?:pdf|docx)$/i.test(selected.name)) {
      return "Choose one PDF or DOCX file.";
    }
    if (selected.size === 0 || selected.size > maxFileSize) return "Choose a non-empty PDF or DOCX no larger than 5 MiB.";
    return "";
  }

  function choose(files: FileList | null) {
    const selected = files?.[0];
    const message = selected ? validateFile(selected, files?.length) : "";
    setError(message);
    setFile(message ? null : selected ?? null);
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const selected = file ?? fileInput.current?.files?.[0];
    const message = validateFile(selected);
    if (message || !selected) {
      setError(message);
      return;
    }
    setProgress(null);
    setExtracting(false);
    await run("upload", async () => {
      const response = await uploadResume(selected, setProgress, () => setExtracting(true));
      if (!await checkResponse(response, true)) return;
      const resume: ResumeMetadata = await response.json();
      setResumes((current) => [resume, ...current]);
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      toast.success("Resume uploaded.");
    });
  }

  function rememberPreview(id: string | null) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("resumeId", id);
    else url.searchParams.delete("resumeId");
    window.history.replaceState(null, "", url);
  }

  async function open(id: string) {
    await run("preview", async () => {
      const response = await fetch(`/api/resumes/${id}`, { cache: "no-store" });
      if (await checkResponse(response)) {
        const detail: ResumeDetail = await response.json();
        rememberResume(id, { score: detail.readiness.score });
        transitionSharedElement(`resume:${id}`, () => {
          setPreview(detail);
          rememberPreview(id);
        });
      }
    });
  }

  function remove(id: string) {
    setConfirmation(null);
    startDelete(async () => {
      hideResume(id);
      try {
        const response = await fetch(`/api/resumes/${id}`, { method: "DELETE" });
        if (response.status === 401) return expireSession();
        if (!response.ok) {
          toast.error((await readError(response)).message);
          return;
        }
        setResumes((current) => current.filter((resume) => resume.id !== id));
        setPreview((current) => current?.id === id ? null : current);
        if (new URL(window.location.href).searchParams.get("resumeId") === id) rememberPreview(null);
        toast.success("Resume deleted.");
      } catch {
        toast.error("The resume could not be deleted. Try again.");
      }
    });
  }

  async function changeArchive(resume: ResumeMetadata) {
    await run("archive", async () => {
      const restoring = Boolean(resume.archivedAt);
      const response = await fetch(`/api/resumes/${resume.id}/archive`, {
        method: restoring ? "DELETE" : "POST",
      });
      if (!await checkResponse(response)) return;
      setResumes((current) => current.map((item) =>
        item.id === resume.id ? { ...item, archivedAt: restoring ? null : new Date().toISOString() } : item));
      setPreview((current) => current?.id === resume.id ? null : current);
      if (new URL(window.location.href).searchParams.get("resumeId") === resume.id) rememberPreview(null);
      toast.success(restoring ? "Resume restored." : "Resume archived.");
    });
  }

  const busy = operation !== null || deleting;
  function filterArchived(checked: boolean) {
    setArchiveChecked(checked);
    transitionList(() => setShowArchived(checked));
  }

  const shown = optimisticResumes.filter(({ archivedAt, fileName }) =>
    Boolean(archivedAt) === showArchived && fileName.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => {
      const recent = b.createdAt.localeCompare(a.createdAt);
      if (sort === "name") return a.fileName.localeCompare(b.fileName) || recent;
      if (sort === "score") return (cards[b.id]?.score ?? -1) - (cards[a.id]?.score ?? -1) || recent;
      return recent;
    });
  const menuResume = shown.find(({ id }) => id === menuId);

  function filters() {
    return <>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={archiveChecked} onChange={(event) => filterArchived(event.target.checked)} />
          Show archived resumes
        </label>
        {!!optimisticResumes.length && <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_10rem]">
          <label className="text-sm font-semibold">Search resumes
            <Input type="search" value={searchText} onChange={(event) => {
              const value = event.target.value;
              setSearchText(value);
              transitionList(() => setQuery(value));
            }} />
          </label>
          <label className="text-sm font-semibold">Sort by
            <Select value={sort} onChange={(event) => { const value = event.target.value as typeof sort; transitionList(() => setSort(value)); }}>
              <option value="recent">Recent uploads</option><option value="score">Readiness score</option><option value="name">Name</option>
            </Select>
          </label>
        </div>}
    </>;
  }

  function resumeActions(resume: ResumeMetadata) {
    const actionTarget = "flex min-h-11 items-center lg:min-h-0";
    return <>
        {!resume.archivedAt && !resume.builderDraft && <Link className={`${linkClass} ${actionTarget}`} onClick={() => setMenuId("")} href={`/compare?resumeId=${resume.id}`}>Compare resume</Link>}
        <Link className={`${linkClass} ${actionTarget}`} onClick={() => setMenuId("")} href={`/resume-editor?resumeId=${resume.id}`}>Open in resume builder</Link>
        <button type="button" className={`${linkClass} ${actionTarget} text-left`}
        disabled={busy || Boolean(confirmation)} onClick={() => { setMenuId(""); void changeArchive(resume); }}>
        {resume.archivedAt ? "Restore" : "Archive"}
        </button>
        <button type="button" className={`${actionTarget} text-left font-semibold text-danger hover:underline`}
        disabled={busy || Boolean(confirmation)} aria-label={`Delete ${resume.fileName}`}
        onClick={() => { setMenuId(""); setConfirmation(resume); }}>Delete</button>
    </>;
  }

  return (
    <>
      <form onSubmit={upload} aria-busy={operation === "upload"} className="space-y-3">
        <div id="resume-file" className={`space-y-2 rounded-xl border-2 border-dashed p-4 ${dragOver ? "border-focus bg-tint" : "border-border-strong bg-surface-muted"}`}
          onDragOver={(event) => { event.preventDefault(); if (!busy && !confirmation) setDragOver(true); }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOver(false); }}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            if (!busy && !confirmation) {
              if (fileInput.current) fileInput.current.value = "";
              choose(event.dataTransfer.files);
            }
          }}>
          <label htmlFor="resume-file-input" className="block font-semibold">Resume file</label>
          <input id="resume-file-input" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" tabIndex={-1}
            disabled={busy || Boolean(confirmation)} ref={fileInput} className="sr-only"
            aria-describedby={error ? "resume-file-hint resume-file-error" : "resume-file-hint"} aria-invalid={Boolean(error)}
            onChange={(event) => choose(event.currentTarget.files)} />
          <p id="resume-file-hint" className="text-sm text-ink-muted">Drop a text-based PDF or DOCX up to 5 MiB, or choose it from your device. <Link className={linkClass} href="/data-privacy">What we store</Link></p>
          <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={busy || Boolean(confirmation)}>
            <Upload aria-hidden="true" className="size-4" /> Choose file
          </Button>
          {file && <p className="wrap-anywhere text-sm" role="status">{file.name} · {size.format(file.size / 1024)} KiB</p>}
          {error && <p id="resume-file-error" role="alert" className="text-sm font-medium text-danger">{error}</p>}
        </div>
        <div className="mobile-action-bar">
          <Button type="submit" disabled={busy || Boolean(confirmation)}>Upload resume</Button>
        </div>
        {operation === "upload" && <div>
          <p role="status" className="text-sm">{extracting ? "Extracting document text…" : "Uploading resume…"}</p>
          <progress className="w-full accent-brand" max={1} value={extracting ? undefined : progress ?? undefined}
            aria-label={extracting ? "Extracting text" : "Upload progress"} />
        </div>}
      </form>

      <div aria-live="polite" className="mt-4 text-sm font-medium text-link">
        {operation === "preview" ? "Loading preview…" : ""}
      </div>

      <section aria-labelledby="resume-library-title" className="mt-8">
        <h2 id="resume-library-title" className="text-xl font-semibold">Uploaded resumes</h2>
        {filters()}
        <div className="mt-3"><MobileFilters title="Resume filters">{filters()}</MobileFilters></div>
        {shown.length === 0 ? showArchived && !query.trim() ? (
          <EmptyState message="No archived resumes." action={{ label: "Show active resumes", onClick: () => filterArchived(false) }} />
        ) : !optimisticResumes.some((resume) => Boolean(resume.archivedAt) === showArchived) ? (
          <EmptyState message="No resumes uploaded yet." action={{ label: "Select a resume file", onClick: () => fileInput.current?.click() }} />
        ) : <EmptyState message="No resumes match your search." action={{ label: "Clear search", onClick: () => { setSearchText(""); transitionList(() => setQuery("")); } }} /> : (
          <ul className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-3">
            {shown.map((resume) => {
              const details = cards[resume.id];
              const score = preview?.id === resume.id ? preview.readiness.score : details?.score;
              return <SwipeResumeCard key={resume.id} onActions={() => setMenuId(resume.id)}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <FileText aria-hidden="true" className="mb-2 size-5 text-link" />
                    <h3 data-shared-source={`resume:${resume.id}`} className="wrap-anywhere font-semibold">{resume.fileName}</h3>
                    {(resume.sourceResumeId || resume.builderDraft) && <p className="text-sm text-ink-muted">{resume.builderDraft ? "Builder draft" : "Resume version"}</p>}
                  </div>
                  <div className="shrink-0 text-center">
                    <ScoreRing compact score={score ?? null} label="Readiness score" />
                    <p aria-hidden="true" className="text-xs text-ink-muted">Readiness</p>
                  </div>
                </div>
                <p className="text-sm text-ink-muted">{resume.format.toUpperCase()} · {date.format(new Date(resume.createdAt))} · {size.format(resume.fileSize / 1024)} KiB</p>
                <p className="text-sm text-ink-muted">{details?.lastUsed ? `Last used on this browser ${date.format(new Date(details.lastUsed))}` : "No use recorded on this browser"}</p>
                {score === undefined && <p className="text-sm text-ink-muted">Open preview to see readiness.</p>}
                <div className="flex flex-wrap items-start gap-3">
                  <Button size="sm" variant="secondary" disabled={busy || Boolean(confirmation)}
                    aria-label={`Preview ${resume.fileName}`} onClick={() => void open(resume.id)}>Preview</Button>
                  <details className="relative">
                    <summary {...touchActivation(() => setMenuId(resume.id), (event) => {
                      if (!isMobileWorkspace()) return;
                      event.preventDefault();
                      setMenuId(resume.id);
                    })} aria-label={`Actions for ${resume.fileName}`} className="grid min-h-11 w-11 cursor-pointer list-none place-items-center rounded-lg border border-field-border">
                      <Ellipsis aria-hidden="true" className="size-5" />
                    </summary>
                    <div className="absolute end-0 z-10 mt-1 grid w-36 gap-2 rounded-ui-control border glass-surface p-3 text-sm shadow-ui-raised">
                      {resumeActions(resume)}
                    </div>
                  </details>
                </div>
              </SwipeResumeCard>;
            })}
          </ul>
        )}
      </section>

      {menuResume && <Dialog open onOpenChange={() => setMenuId("")}
        title="Resume actions" description={menuResume.fileName} placement="bottom">
        <div className="grid gap-1 [&>a]:flex [&>a]:min-h-11 [&>a]:items-center [&>button]:min-h-11">
          {resumeActions(menuResume)}
        </div>
      </Dialog>}

      {confirmation && (
        <section aria-labelledby="delete-resume-title" className="mt-4 rounded-lg border border-danger bg-danger-surface p-4">
          <h2 id="delete-resume-title" className="wrap-anywhere font-semibold">Delete {confirmation.fileName}?</h2>
          <p className="mt-1 text-sm text-ink-muted">This permanently removes the saved resume text, its tailored drafts, and associated reports.</p>
          <div className="mt-3 flex gap-4">
            <button type="button" className="rounded-lg bg-danger px-3 py-2 font-semibold text-on-danger disabled:opacity-60"
              disabled={busy} onClick={() => void remove(confirmation.id)}>
              Delete resume
            </button>
            <button type="button" className={linkClass} disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button>
          </div>
        </section>
      )}

      <ReadinessComparison resumes={resumes} />
      {preview && (
        <section aria-labelledby="resume-preview-title" className="mt-6">
          <h2 id="resume-preview-title" data-shared-destination={`resume:${preview.id}`} className="wrap-anywhere text-xl font-semibold">Preview of {preview.fileName}</h2>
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
          {(preview.contactFields.email || preview.contactFields.phone) && <section aria-labelledby="resume-contact-title" className="mt-4 space-y-2">
            <h3 id="resume-contact-title" className="font-semibold">Detected contact details</h3>
            <p className="text-sm text-ink-muted">Check these details against your original document. This preview is private.</p>
            <dl className="space-y-1 text-sm">
              {preview.contactFields.email && <div><dt>Email</dt><dd className="wrap-anywhere">{preview.contactFields.email}</dd></div>}
              {preview.contactFields.phone && <div><dt>Phone</dt><dd>{preview.contactFields.phone}</dd></div>}
            </dl>
          </section>}
          <ContactPreviewPanel key={preview.id} text={preview.extractedText} />
          <ReadabilityPanel readiness={preview.readiness} format={preview.format} />
          <FormattingPanel text={preview.extractedText} />
          <div id="resume-analysis"><AnalysisPanel key={preview.id} resumeId={preview.id} extractedText={preview.extractedText} /></div>
        </section>
      )}
    </>
  );
}
