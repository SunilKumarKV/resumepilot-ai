"use client";

import { SkillEvidenceChip } from "./skill-evidence-chip";
import { useId, useState } from "react";
import { Tabs } from "./ui/tabs";
import type { MatchResult } from "./match-result";

type Filter = "all" | "matched" | "unevidenced";

export function MatchEvidence({ components }: { components: MatchResult["components"] }) {
  const filterName = useId();
  const [filter, setFilter] = useState<Filter>("all");
  const entries = [
    ...components.required.requirements.map((requirement) => ({ ...requirement, category: "Required" })),
    ...components.preferred.requirements.map((requirement) => ({ ...requirement, category: "Preferred" })),
  ].filter((item) => filter === "all" || item.status === filter);

  function column(side: "Resume evidence" | "Job requirements") {
    return <div className="min-w-0 space-y-3 rounded-xl border border-border bg-surface p-4">
      <h3 className="font-semibold">{side}</h3>
      {entries.length === 0 ? <p className="text-sm text-ink-muted">No skills in this view.</p> :
        <ul className="space-y-2">
          {entries.map((item) => <li key={`${item.category}:${item.name}`}
            className={`wrap-anywhere rounded-lg px-3 py-2 text-sm ${item.status === "matched" ? "bg-tint text-ink-strong" : "bg-surface-muted"}`}>
            <p className="font-semibold">{item.name}</p>
            <p className="text-ink-muted">{side === "Job requirements" ? `${item.category} · ${item.status === "matched" ? "Matched" : "Missing evidence"}` :
              item.status === "matched" ? `Matched · ${item.evidence.map(({ name }) => name).join(", ")}` : "No matching resume evidence"}</p>
            <SkillEvidenceChip requirement={item} />
          </li>)}
        </ul>}
    </div>;
  }

  const resume = column("Resume evidence");
  const job = column("Job requirements");
  return <section aria-label="Compare skills side by side" className="space-y-3">
    <fieldset className="flex flex-wrap gap-2">
      <legend className="mb-2 text-sm font-semibold">Show skills</legend>
      {([["all", "All"], ["matched", "Matched"], ["unevidenced", "Missing"]] as const).map(([value, label]) =>
        <label key={value} className="cursor-pointer">
          <input className="peer sr-only" type="radio" name={filterName} checked={filter === value} onChange={() => setFilter(value)} />
          <span className="inline-flex min-h-9 items-center rounded-lg border border-field-border px-3 text-sm font-semibold peer-checked:border-brand peer-checked:bg-brand peer-checked:text-on-brand peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
            {label}
          </span>
        </label>)}
    </fieldset>
    <div className="hidden grid-cols-2 items-start gap-4 lg:grid">{resume}{job}</div>
    <div className="lg:hidden">
      <Tabs label="Skill comparison" items={[
        { value: "resume", label: "Resume", content: resume },
        { value: "job", label: "Job", content: job },
      ]} />
    </div>
  </section>;
}
