"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Quote } from "lucide-react";

export type EvidenceExcerpt = { source: string; excerpt: string };

export function EvidenceChip({ subject, excerpts = [], note }: {
  subject: string;
  excerpts?: EvidenceExcerpt[];
  note?: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const open = (hovered || focused || pinned) && !dismissed;
  const label = excerpts.length ? "View evidence" : "Evidence unavailable";

  useEffect(() => {
    if (!open) return;
    function dismiss() {
      setPinned(false);
      setDismissed(true);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") dismiss();
    }
    function onOutside(event: PointerEvent) {
      if (pinned && event.target instanceof Node && !root.current?.contains(event.target)) dismiss();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onOutside);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onOutside);
    };
  }, [open, pinned]);

  return <div ref={root} className={`relative mt-2 min-w-0 ${open ? "z-10" : ""}`}
    onPointerLeave={() => setHovered(false)}>
    <button type="button" aria-label={`${label} for ${subject}`} aria-expanded={open} aria-controls={id}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") {
          setHovered(true);
          setDismissed(false);
        }
      }}
      onFocus={() => { setFocused(true); setDismissed(false); }}
      onBlur={() => setFocused(false)}
      onClick={() => { setPinned(!pinned); setDismissed(pinned); }}
      className="inline-flex min-h-11 lg:min-h-9 max-w-full items-center gap-1.5 rounded-full border border-field-border bg-surface px-3 text-left text-xs font-semibold text-link hover:bg-surface-hover">
      <Quote aria-hidden="true" className="size-3.5 shrink-0" />{label}
    </button>
    <div id={id} hidden={!open} className="absolute start-0 top-full w-full max-w-sm rounded-ui-control border border-field-border bg-surface p-3 text-sm font-normal text-ink shadow-ui-raised">
      {open && excerpts.map(({ source, excerpt }, index) => <div key={index} className="mb-2 last:mb-0">
        <p className="font-semibold text-ink-muted">{source}</p>
        <blockquote className="mt-1 whitespace-pre-wrap wrap-anywhere border-s-2 border-link ps-2">{excerpt}</blockquote>
      </div>)}
      {open && note && <p className="wrap-anywhere">{note}</p>}
    </div>
  </div>;
}
