"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { linkClass } from "../../components/form-feedback";
import { candidateApi } from "../../lib/candidate-api";

export type BuilderChoice = { id: string; fileName: string; createdAt: string; immutable: boolean; canImport: boolean; canDuplicate: boolean };

export function ResumePicker({ resumes }: { resumes: BuilderChoice[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function start(action: "blank" | "import" | "duplicate", sourceId?: string) {
    setPending(true);
    setError("");
    try {
      const { id } = await candidateApi<{ id: string }>("/resume-editor", "POST", { action, sourceId });
      router.push(`/resume-editor?resumeId=${id}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The draft could not be created.");
    } finally {
      setPending(false);
    }
  }

  return <div className="space-y-4">
    <p>Start a draft, import a reviewed PDF or DOCX profile, or duplicate a resume.</p>
    <Button disabled={pending} onClick={() => void start("blank")}>Start a blank resume</Button>
    {pending && <p role="status">Creating draft…</p>}
    {error && <p role="alert" className="text-danger">{error}</p>}
    {!resumes.length && <p>No resumes to import or duplicate. <Link className={linkClass} href="/resumes">Open resumes</Link></p>}
    <ul className="space-y-3">
      {resumes.map(({ id, fileName, immutable, canImport, canDuplicate }) => <li key={id} className="rounded-lg border border-border p-3">
        <Link className={`${linkClass} wrap-anywhere`} href={`/resume-editor?resumeId=${id}`}>{fileName}</Link>
        <div className="mt-2 flex flex-wrap gap-2">
          {canImport && !immutable && <Button size="sm" variant="secondary" disabled={pending} onClick={() => void start("import", id)}>Import reviewed profile<span className="sr-only"> from {fileName}</span></Button>}
          {canDuplicate && <Button size="sm" variant="ghost" disabled={pending} onClick={() => void start("duplicate", id)}>Duplicate<span className="sr-only"> {fileName}</span></Button>}
        </div>
      </li>)}
    </ul>
  </div>;
}
