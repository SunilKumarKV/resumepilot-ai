"use client";

import { ArrowUpRight, BriefcaseBusiness, Columns2, FileText, Search, Upload, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { destinations } from "../lib/workspace-destinations";
import { expireSession } from "../lib/session-feedback";
import { cn } from "../lib/cn";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Input } from "./ui/input";

type Command = { href: string; label: string; icon: LucideIcon; group: string };
type Resume = { id: string; fileName: string };
type Job = { id: string; title: string };

const quickActions: Command[] = [
  { href: "/resumes#resume-file", label: "Upload resume", icon: Upload, group: "Action" },
  { href: "/compare", label: "New comparison", icon: Columns2, group: "Action" },
];
const pages = [
  ...destinations,
  { href: "/compare/versions", label: "Compare versions", icon: Columns2 },
  { href: "/compare/workspace", label: "Job comparison and tailoring", icon: Columns2 },
].map((page) => ({ ...page, group: "Page" }));

async function list<T>(path: string, signal: AbortSignal): Promise<T[]> {
  const response = await fetch(`/api/${path}`, { cache: "no-store", signal });
  if (response.status === 401) {
    expireSession();
    throw new Error("Session expired");
  }
  if (!response.ok) throw new Error("Search unavailable");
  return response.json();
}

export function CommandPalette() {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [records, setRecords] = useState<Command[]>([]);
  const [pending, setPending] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const activeOption = useRef<HTMLLIElement>(null);

  function openPalette() {
    setQuery("");
    setActive(0);
    setOpen(true);
  }

  useEffect(() => {
    function keyboard(event: globalThis.KeyboardEvent) {
      if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      if (!open) openPalette();
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      setPending(true);
      setUnavailable(false);
      setRecords([]);
      const [resumes, saved, practice, live] = await Promise.allSettled([
        list<Resume>("resumes", signal), list<Job>("jobs", signal),
        list<Job>("job-catalog", signal), list<Job>("campus-jobs", signal),
      ]);
      if (signal.aborted) return;
      setRecords([
        ...(resumes.status === "fulfilled" ? resumes.value.map(({ id, fileName }) => ({
          href: `/resumes?resumeId=${encodeURIComponent(id)}`, label: fileName, icon: FileText, group: "Resume",
        })) : []),
        ...(saved.status === "fulfilled" ? saved.value.map(({ id, title }) => ({
          href: `/jobs?jobId=${encodeURIComponent(id)}`, label: title, icon: BriefcaseBusiness, group: "Saved job",
        })) : []),
        ...(practice.status === "fulfilled" ? practice.value.map(({ id, title }) => ({
          href: `/jobs?sampleId=${encodeURIComponent(id)}`, label: title, icon: BriefcaseBusiness, group: "Practice job",
        })) : []),
        ...(live.status === "fulfilled" ? live.value.map(({ id, title }) => ({
          href: `/placement/live/${encodeURIComponent(id)}`, label: title, icon: BriefcaseBusiness, group: "Campus job",
        })) : []),
      ]);
      setUnavailable([resumes, saved, practice, live].some((result) => result.status === "rejected"));
      setPending(false);
    })();
    return () => controller.abort();
  }, [open]);

  const search = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const results = search.length ? [...quickActions, ...pages, ...records].filter(({ label, group }) =>
    search.every((term) => `${label} ${group}`.toLowerCase().includes(term))).slice(0, 20) : [...quickActions, ...pages];
  const selected = Math.min(active, results.length - 1);

  useEffect(() => {
    if (open) activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [open, selected]);

  function go(command: Command) {
    setOpen(false);
    router.push(command.href);
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !results.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((selected + step + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(results[selected]);
    }
  }

  return <>
    <div className="flex items-center gap-2">
      <Button variant="secondary" size="sm" aria-label="Search workspace" aria-keyshortcuts="Meta+K Control+K" aria-haspopup="dialog" aria-expanded={open}
        className="gap-1.5 px-2.5" onClick={openPalette}>
        <Search aria-hidden="true" className="size-4" />
        <span>Search</span>
      </Button>
      <kbd aria-hidden="true" className="hidden rounded border border-border px-1 text-xs text-ink-muted sm:inline">⌘ / Ctrl K</kbd>
    </div>
    <Dialog open={open} onOpenChange={setOpen} title="Search workspace">
      <label htmlFor={`${id}-input`} className="sr-only">Search pages, resumes, and jobs</label>
      <Input id={`${id}-input`} data-dialog-initial-focus="" role="combobox" autoComplete="off"
        aria-expanded={open} aria-controls={`${id}-results`} aria-autocomplete="list"
        aria-activedescendant={open && selected >= 0 ? `${id}-option-${selected}` : undefined}
        placeholder="Find pages, resumes, or jobs…" value={query}
        onChange={(event) => { setQuery(event.target.value); setActive(0); }} onKeyDown={navigate} />
      <ul id={`${id}-results`} role="listbox" aria-label="Workspace search results"
        className="mt-3 max-h-[min(46dvh,24rem)] space-y-1 overflow-auto p-1">
        {results.map((command, index) => <li key={`${command.group}:${command.href}`} id={`${id}-option-${index}`} role="option"
          aria-selected={selected === index} ref={selected === index ? activeOption : undefined}
          onMouseDown={(event) => event.preventDefault()} onClick={() => go(command)}
          className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm",
            selected === index ? "bg-tint font-semibold text-ink-strong" : "hover:bg-surface-hover")}>
          <command.icon aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 wrap-anywhere">{command.label}<span className="block text-xs font-normal text-ink-muted">{command.group}</span></span>
          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
        </li>)}
      </ul>
      <p role="status" className="mt-2 text-sm text-ink-muted">
        {pending && search.length > 0 ? "Searching resumes and jobs…" :
          results.length ? `${results.length} results shown` : "No matching results."}
        {unavailable && search.length > 0 ? " Some resumes or jobs could not be loaded." : ""}
      </p>
    </Dialog>
  </>;
}
