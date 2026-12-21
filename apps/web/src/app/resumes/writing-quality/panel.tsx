"use client";

import { EvidenceChip } from "../../../components/ui/evidence-chip";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/button";
import { Field } from "../../../components/ui/field";
import { Input } from "../../../components/ui/input";
import { actionVerbs, checkWriting } from "./checks";

export function WritingQualityPanel({ text }: { text: string }) {
  const [ignoreInput, setIgnoreInput] = useState("");
  const [ignored, setIgnored] = useState<string[]>([]);
  const { findings, summary } = useMemo(() => checkWriting(text, ignored), [text, ignored]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIgnored(ignoreInput.split(/[\s,]+/u).filter(Boolean));
  }

  return <section className="min-w-0 space-y-3" aria-label="Writing advisory">
    <p>These checks use the extracted text and leave the score unchanged. Spelling covers a list of common English misspellings. Review the original document before editing.</p>
    <form onSubmit={apply} className="space-y-2">
      <Field label="Ignore spelling words" hint="Separate words with spaces or commas. Applied to this preview only.">
        <Input maxLength={500} value={ignoreInput} onChange={(event) => setIgnoreInput(event.target.value)} />
      </Field>
      <Button variant="secondary" type="submit">Apply ignore list</Button>
    </form>
    <h4 className="font-semibold">Professional summary</h4>
    {summary ? <p>{summary.words} words · {summary.specificity ? "Specificity cue found" : "Review specificity"} · {summary.relevance ? "Role or field cue found" : "Review role relevance"}</p>
      : <p>No summary text found under a standalone Summary or Profile heading.</p>}
    <h4 className="font-semibold">Action verbs by category</h4>
    <p>Choose a verb that describes the work you actually did.</p>
    <dl className="grid gap-2 sm:grid-cols-2">
      {Object.entries(actionVerbs).map(([category, verbs]) => <div key={category}>
        <dt className="font-medium">{category}</dt><dd>{verbs.join(", ")}</dd>
      </div>)}
    </dl>
    <p role="status">{findings.length ? `${findings.length} findings${findings.length === 100 ? " (display limit)" : ""}` : "No findings from the supported checks."}</p>
    <ul className="space-y-2">
      {findings.map(({ kind, start, end, excerpt, line, column, advice }) => <li key={`${kind}:${start}:${end}:${advice}`} className="wrap-anywhere rounded-lg border border-border p-3">
        <p className="font-semibold">{kind} · Line {line}, column {column}</p>
        <q className="whitespace-pre-wrap">{excerpt}</q>
        <EvidenceChip subject={`${kind}, line ${line}, column ${column}`}
          excerpts={[{ source: `Extracted resume text · Line ${line}, column ${column}`, excerpt }]} />
        <p>{advice}</p>
      </li>)}
    </ul>
  </section>;
}
