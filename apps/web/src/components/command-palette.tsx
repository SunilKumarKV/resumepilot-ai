"use client";

import dynamic from "next/dynamic";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "./ui/button";

const CommandPalettePanel = dynamic(() => import("./command-palette-panel").then((module) => module.CommandPalettePanel), {
  loading: () => <span role="status" className="sr-only">Loading workspace search…</span>,
});

export function CommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function keyboard(event: globalThis.KeyboardEvent) {
      if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, []);

  return <>
    <Button variant="secondary" size="sm" aria-label="Search workspace" aria-keyshortcuts="Meta+K Control+K" aria-haspopup="dialog" aria-expanded={open}
      className="gap-1.5 px-2.5" onClick={() => setOpen(true)}>
      <Search aria-hidden="true" className="size-4" />
      <span className="inline">Search</span>

    </Button>
    <kbd aria-hidden="true" className="hidden rounded border border-border px-1 text-xs text-ink-muted lg:inline">⌘ / Ctrl K</kbd>
    {open && <CommandPalettePanel close={() => setOpen(false)} />}
  </>;
}
