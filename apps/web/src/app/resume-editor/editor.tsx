"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";
import { Textarea } from "../../components/ui/textarea";
import { linkClass } from "../../components/form-feedback";
import { candidateApi } from "../../lib/candidate-api";

const labels = { skills: "Skills", education: "Education", projects: "Projects", internships: "Internships", workExperience: "Work experience", certifications: "Certifications" };
type Section = keyof typeof labels;
type Entry = { name: string; details: string | null; bullets: string[] };
type Content = { title: string; sections: Record<Section, Entry[]> };
type Version = { id: string; fileName: string; createdAt: string };
type SaveInfo = { revision: number; readiness: { score: number | null } };
export type Draft = Content & SaveInfo & { versions: Version[] };

export function Editor({ id, initial }: { id: string; initial: Draft }) {
  const [content, setContent] = useState<Content>({ title: initial.title, sections: initial.sections });
  const [saved, setSaved] = useState<Content>(content);
  const [info, setInfo] = useState<SaveInfo>(initial);
  const [versions, setVersions] = useState(initial.versions);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const savingNow = useRef(false);
  const dirty = content !== saved;
  const valid = Boolean(content.title.trim()) && Object.values(content.sections).every((entries) => entries.every(({ name }) => name.trim()));

  useEffect(() => {
    if (!dirty || !valid || saving || error) return;
    const timer = setTimeout(() => {
      if (savingNow.current) return;
      savingNow.current = true;
      setSaving(true);
      void candidateApi<SaveInfo>(`/resume-editor/${id}`, "PATCH", { ...content, revision: info.revision })
        .then((result) => { setInfo(result); setSaved(content); })
        .catch((failure: Error) => setError(failure.message))
        .finally(() => { savingNow.current = false; setSaving(false); });
    }, 600);
    return () => clearTimeout(timer);
  }, [content, dirty, error, id, info.revision, saving, valid]);

  function entries(section: Section, update: (items: Entry[]) => Entry[]) {
    setContent((previous) => ({ ...previous, sections: { ...previous.sections, [section]: update(previous.sections[section]) } }));
  }

  async function publish() {
    setPublishing(true);
    try {
      const version = await candidateApi<Version>(`/resume-editor/${id}/versions`, "POST");
      setVersions((items) => [version, ...items]);
      toast.success("Resume version saved.");
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "The version could not be saved.");
    } finally {
      setPublishing(false);
    }
  }

  return <div className="space-y-5">
    <p>The editor saves a separate draft. Your original resume and earlier versions remain available.</p>
    <p role="status" className="text-sm text-ink-muted">{saving ? "Saving draft…" : dirty ? valid ? "Draft has unsaved changes." : "Complete the title and entry names to save." : "Draft saved."}</p>
    {error && <div role="alert" className="text-danger"><p>{error}</p><Button variant="secondary" onClick={() => setError("")}>Retry save</Button></div>}
    <Field label="Resume title"><Input maxLength={120} required value={content.title} onChange={(event) => setContent({ ...content, title: event.target.value })} /></Field>
    {(Object.keys(labels) as Section[]).map((section) => <details key={section} className="rounded-xl border border-border p-4">
      <summary className="cursor-pointer font-semibold">{labels[section]} ({content.sections[section].length})</summary>
      <div className="mt-3 space-y-4">
        {content.sections[section].map((entry, index) => {
          const change = (patch: Partial<Entry>) => entries(section, (items) => items.map((item, at) => at === index ? { ...item, ...patch } : item));
          return <fieldset key={index} className="space-y-3 rounded-lg border border-border p-3">
            <legend>Entry {index + 1}</legend>
            <Field label="Name"><Input required value={entry.name} maxLength={120} onChange={(event) => change({ name: event.target.value })} /></Field>
            <Field label="Details"><Textarea value={entry.details ?? ""} maxLength={180} onChange={(event) => change({ details: event.target.value || null })} /></Field>
            <Field label="Bullets" hint="One bullet per line, up to 12."><Textarea value={entry.bullets.join("\n")} maxLength={4211} onChange={(event) =>
              change({ bullets: event.target.value.split("\n").slice(0, 12).map((line) => line.slice(0, 350)) })} /></Field>
            <Button variant="ghost" onClick={() => entries(section, (items) => items.filter((_, at) => at !== index))}>Remove entry</Button>
          </fieldset>;
        })}
        <Button variant="secondary" disabled={content.sections[section].length >= 24} onClick={() =>
          entries(section, (items) => [...items, { name: "", details: null, bullets: [] }])}>Add entry</Button>
      </div>
    </details>)}
    <section aria-labelledby="editor-readiness">
      <h2 id="editor-readiness" className="font-semibold">Draft readiness</h2>
      <p>{info.readiness.score === null ? "Insufficient assessment coverage" : `${info.readiness.score}% readiness`}</p>
    </section>
    <div className="flex flex-wrap items-center gap-3">
      <Button loading={publishing} disabled={dirty || saving} onClick={() => void publish()}>Save as resume version</Button>
      {!dirty && <a className={linkClass} href={`/api/resume-editor/${id}/pdf`}>Download resume PDF</a>}
    </div>
    <section aria-labelledby="version-history"><h2 id="version-history" className="font-semibold">Version history</h2>
      <ul className="mt-2 space-y-2">{versions.map((version) => <li key={version.id} className="wrap-anywhere">
        <Link className={linkClass} href={`/resume-editor?resumeId=${version.id}`}>{version.fileName}</Link>
        {" · "}<time dateTime={version.createdAt}>{version.createdAt.slice(0, 10)}</time>
      </li>)}</ul>
      <Link className={linkClass} href="/compare/versions">Compare resume versions</Link>
    </section>
  </div>;
}
