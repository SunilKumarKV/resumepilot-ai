"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";
import { Select } from "../../components/ui/select";
import { Textarea } from "../../components/ui/textarea";
import { linkClass } from "../../components/form-feedback";
import { EditorPreview } from "./editor-preview";
import { TemplateThumbnails } from "./template-thumbnails";
import { QuantificationPanel } from "./quantification-panel";
import { ReorderGroup, ReorderItem, reorder } from "./reorder";
import { ShareVersion } from "./share-version";
import { candidateApi } from "../../lib/candidate-api";

const labels = { skills: "Skills", education: "Education", projects: "Projects", internships: "Internships", workExperience: "Work experience", certifications: "Certifications" };
const templates = { classic: "Classic single-column", modern: "Modern centered header" };
const fonts = { compact: "Compact", standard: "Standard", large: "Large" };
const accents = { ink: "Ink", teal: "Teal", navy: "Navy" };
type Section = keyof typeof labels;
type Entry = { name: string; details: string | null; bullets: string[] };
type Settings = { template: keyof typeof templates; typography: keyof typeof fonts; accent: keyof typeof accents };
export type Content = { title: string; summary: string; sections: Record<Section, Entry[]>; order: Section[]; settings: Settings };
type Version = { id: string; fileName: string; createdAt: string; immutable: boolean; archived: boolean };
type SaveInfo = { revision: number; readiness: { score: number | null } };
export type Draft = Content & SaveInfo & { versions: Version[]; immutable: boolean; rootId: string };

function move<T>(items: T[], from: number, direction: -1 | 1) {
  const next = [...items];
  const to = from + direction;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}


export function Editor({ id, initial }: { id: string; initial: Draft }) {
  const router = useRouter();
  const [content, setContent] = useState<Content>({
    title: initial.title, summary: initial.summary, sections: initial.sections, order: initial.order, settings: initial.settings,
  });
  const [saved, setSaved] = useState<Content>(content);
  const [info, setInfo] = useState<SaveInfo>(initial);
  const [versions, setVersions] = useState(initial.versions);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [addSection, setAddSection] = useState<Section | "">("");
  const savingNow = useRef(false);
  const dirty = content !== saved;
  const valid = Boolean(content.title.trim()) && Object.values(content.sections).every((entries) => entries.every(({ name }) => name.trim()));
  const immutable = initial.immutable;

  useEffect(() => {
    if (immutable || !dirty || !valid || saving || error) return;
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
  }, [content, dirty, error, id, immutable, info.revision, saving, valid]);

  useEffect(() => {
    if (!dirty) return;
    const preventLoss = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [dirty]);

  function entries(section: Section, update: (items: Entry[]) => Entry[]) {
    setContent((previous) => ({ ...previous, sections: { ...previous.sections, [section]: update(previous.sections[section]) } }));
  }

  function focus(control: string) {
    requestAnimationFrame(() => document.getElementById(control)?.focus());
  }

  async function run(action: "publish" | "restore" | "duplicate", versionId = id) {
    setPublishing(true);
    try {
      if (action === "duplicate") {
        const version = await candidateApi<Version>("/resume-editor", "POST", { action, sourceId: versionId });
        router.push(`/resume-editor?resumeId=${version.id}`);
        return;
      }
      const version = await candidateApi<Version>(`/resume-editor/${versionId}/${action === "restore" ? "restore" : "versions"}`,
        "POST", action === "publish" ? { revision: info.revision } : undefined);
      toast.success(action === "restore" ? "Restored as a new version." : "Resume version saved.");
      setVersions((items) => [{ ...version, immutable: true, archived: false }, ...items]);
      if (action === "restore") router.push(`/resume-editor?resumeId=${version.id}`);
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "The version could not be saved.");
    } finally {
      setPublishing(false);
    }
  }

  const absent = (Object.keys(labels) as Section[]).filter((section) => !content.order.includes(section));
  const orderedVersions = versions.filter((item) => item.immutable && !item.archived);
  const comparison = orderedVersions.length >= 2
    ? `?before=${encodeURIComponent(orderedVersions[1].id)}&after=${encodeURIComponent(orderedVersions[0].id)}` : "";
  return <div className="space-y-5">
    <p>{immutable ? "This saved version is read-only. Duplicate it to edit, or restore its snapshot as a new version." : "Edits autosave to a draft. Save a version to preserve its content and use it in Compare."}</p>
    {!immutable && <a href="#editor-live-preview" className={`${linkClass} xl:hidden`}>Jump to live preview</a>}
    <p aria-live="polite" className="sr-only">{announcement}</p>
    {error && <div role="alert" className="space-y-2 text-danger"><p>{error} Your unsaved changes are still here.</p>
      <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => setError("")}>Retry save</Button>
        <a className={linkClass} href={`/resume-editor?resumeId=${id}`} target="_blank" rel="noopener noreferrer">Open saved draft in a new tab</a></div></div>}

    <div className="sticky top-20 z-10 space-y-2 rounded-ui-control border border-border-strong glass-surface p-3 shadow-ui-raised">
      {!immutable && <p role="status" className="text-sm text-ink-muted">{saving ? "Saving draft…" : dirty ? valid ? "Draft has unsaved changes." : "Complete the title and entry names to save." : "Draft saved."}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {immutable ? <>
          <Button disabled={publishing} onClick={() => void run("duplicate")}>Duplicate to edit</Button>
          <Button variant="secondary" disabled={publishing} onClick={() => void run("restore")}>Restore as new version</Button>
          {initial.rootId !== id && <Link className={linkClass} href={`/resume-editor?resumeId=${initial.rootId}`}>Back to draft</Link>}
        </> : <Button loading={publishing} disabled={dirty || saving} onClick={() => void run("publish")}>Save as resume version</Button>}
        {!dirty && <>
          <a className={linkClass} href={`/api/resume-editor/${id}/pdf`}>Download resume PDF</a>
          <a className={linkClass} href={`/api/resume-editor/${id}/docx`}>Download resume DOCX</a>
      </>}
    </div>
    </div>

    <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {!immutable && <div className="min-w-0 space-y-4">
        <Field label="Resume title"><Input maxLength={120} required value={content.title} onChange={(event) => setContent({ ...content, title: event.target.value })} /></Field>
        <Field label="Summary"><Textarea maxLength={500} value={content.summary} onChange={(event) => setContent({ ...content, summary: event.target.value })} /></Field>
        <div className="grid gap-2 sm:grid-cols-3">
          <Field label="Template"><Select value={content.settings.template} onChange={(event) =>
            setContent({ ...content, settings: { ...content.settings, template: event.target.value as Settings["template"] } })}>
            {Object.entries(templates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select></Field>
          <Field label="Typography"><Select value={content.settings.typography} onChange={(event) =>
            setContent({ ...content, settings: { ...content.settings, typography: event.target.value as Settings["typography"] } })}>
            {Object.entries(fonts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select></Field>
          <Field label="Accent color"><Select value={content.settings.accent} onChange={(event) =>
            setContent({ ...content, settings: { ...content.settings, accent: event.target.value as Settings["accent"] } })}>
            {Object.entries(accents).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select></Field>
        </div>
        <TemplateThumbnails templates={templates} selected={content.settings.template}
          onSelect={(template) => {
            if (template !== content.settings.template) setContent({ ...content, settings: { ...content.settings, template } });
          }} />
        <ReorderGroup labels={content.order.map((section) => labels[section])}
          onMove={(from, to) => setContent((previous) => ({ ...previous, order: reorder(previous.order, from, to) }))}>
        {content.order.map((section, position) => <ReorderItem key={section} index={position} label={`${labels[section]} section`}><section className="space-y-2 rounded-xl border border-border p-3">
          <details>
            <summary id={`builder-section-${section}`} className="cursor-pointer font-semibold">{labels[section]} ({content.sections[section].length})</summary>
            <div className="mt-3 space-y-4">
              <ReorderGroup labels={content.sections[section].map((entry, at) => entry.name || `Entry ${at + 1}`)}
                onMove={(from, to) => entries(section, (items) => reorder(items, from, to))}>
              {content.sections[section].map((entry, index) => {
                const change = (patch: Partial<Entry>) => entries(section, (items) => items.map((item, at) => at === index ? { ...item, ...patch } : item));
                return <ReorderItem key={index} index={index} label={`${labels[section]} entry ${index + 1}`}><fieldset className="space-y-3 rounded-lg border border-border p-3">
                  <legend>Entry {index + 1}</legend>
                  <Field label="Name"><Input id={`builder-entry-${section}-${index}`} required value={entry.name} maxLength={120} onChange={(event) => change({ name: event.target.value })} /></Field>
                  <Field label="Details"><Textarea value={entry.details ?? ""} maxLength={180} onChange={(event) => change({ details: event.target.value || null })} /></Field>
                  <Field label="Bullets" hint="One bullet per line, up to 12."><Textarea value={entry.bullets.join("\n")} maxLength={4211} onChange={(event) =>
                    change({ bullets: event.target.value.split("\n").slice(0, 12).map((line) => line.slice(0, 350)) })} /></Field>
                  {(["projects", "internships", "workExperience"] as const).some((kind) => kind === section) &&
                    <QuantificationPanel full={entry.bullets.length >= 12} onInsert={(bullet) => change({ bullets: [...entry.bullets, bullet] })} />}
                  <div className="flex flex-wrap gap-1">
                    {([-1, 1] as const).map((direction) => <Button key={direction} size="sm" variant="secondary"
                      disabled={index + direction < 0 || index + direction >= content.sections[section].length}
                      aria-label={`Move ${labels[section]} entry ${index + 1} ${direction < 0 ? "up" : "down"}`}
                      onClick={() => {
                        entries(section, (items) => move(items, index, direction));
                        focus(`builder-entry-${section}-${index + direction}`);
                        setAnnouncement(`Entry moved to position ${index + direction + 1}.`);
                      }}>{direction < 0 ? "Move up" : "Move down"}</Button>)}
                    <Button size="sm" variant="ghost" onClick={() => {
                      entries(section, (items) => items.filter((_, at) => at !== index));
                      focus(`builder-add-${section}`);
                    }}>Remove entry</Button>
                  </div>
                </fieldset></ReorderItem>;
              })}
              </ReorderGroup>
              <Button id={`builder-add-${section}`} variant="secondary" disabled={content.sections[section].length >= 24} onClick={() => {
                entries(section, (items) => [...items, { name: "", details: null, bullets: [] }]);
                focus(`builder-entry-${section}-${content.sections[section].length}`);
              }}>Add entry</Button>
            </div>
          </details>
          <div className="flex flex-wrap gap-1">
            {([-1, 1] as const).map((direction) => <Button key={direction} size="sm" variant="secondary"
              aria-label={`Move ${labels[section]} section ${direction < 0 ? "up" : "down"}`}
              disabled={position + direction < 0 || position + direction >= content.order.length}
              onClick={() => {
                setContent({ ...content, order: move(content.order, position, direction) });
                focus(`builder-section-${section}`);
                setAnnouncement(`${labels[section]} moved to position ${position + direction + 1}.`);
              }}>{direction < 0 ? "Move up" : "Move down"}</Button>)}
            <Button size="sm" variant="ghost" aria-label={`Remove ${labels[section]} section`} onClick={() => {
              if (content.sections[section].length && !window.confirm(`Remove ${labels[section]} and all its draft entries?`)) return;
              setContent({ ...content, order: content.order.filter((item) => item !== section), sections: { ...content.sections, [section]: [] } });
              focus("builder-add-section");
              setAnnouncement(`${labels[section]} removed from the draft.`);
            }}>Remove section</Button>
          </div>
        </section></ReorderItem>)}
        </ReorderGroup>
        {!!absent.length && <div className="flex flex-wrap items-end gap-2">
          <Field label="Section to add"><Select id="builder-add-section" value={addSection} onChange={(event) => setAddSection(event.target.value as Section | "")}>
            <option value="">Choose a section</option>{absent.map((section) => <option key={section} value={section}>{labels[section]}</option>)}
          </Select></Field>
          <Button variant="secondary" disabled={!addSection} onClick={() => {
            if (!addSection) return;
            setContent({ ...content, order: [...content.order, addSection] });
            setAddSection("");
            focus(`builder-section-${addSection}`);
          }}>Add section</Button>
        </div>}
      </div>}
      <EditorPreview content={content} />
    </div>

    <section aria-labelledby="editor-readiness">
      <h2 id="editor-readiness" className="font-semibold">{immutable ? "Version readiness" : "Draft readiness"}</h2>
      <p>{info.readiness.score === null ? "Insufficient assessment coverage" : `${info.readiness.score}% readiness`}</p>
    </section>
    {immutable && <ShareVersion id={id} />}
    <section aria-labelledby="version-history"><h2 id="version-history" className="font-semibold">Version history</h2>
      <ul className="mt-2 space-y-2">{versions.map((version) => <li key={version.id} className="wrap-anywhere">
        {dirty ? version.fileName : <Link className={linkClass} href={`/resume-editor?resumeId=${version.id}`}>{version.fileName}</Link>}
        {" · "}<time dateTime={version.createdAt}>{version.createdAt.slice(0, 10)}</time>
        {version.archived && " · Archived"}
      </li>)}</ul>
      {!dirty && <Link className={linkClass} href={`/compare/versions${comparison}`}>Compare resume versions</Link>}
    </section>
  </div>;
}
