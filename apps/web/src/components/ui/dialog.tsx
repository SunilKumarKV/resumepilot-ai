"use client";

import { useLayoutEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { cycleTabFocus } from "./focus-cycle";
import { Button } from "./button";

export function Dialog({ open, onOpenChange, title, description, children, dismissible = true, placement = "center" }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; dismissible?: boolean; placement?: "center" | "bottom" | "side";
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    const trigger = document.activeElement;
    element.showModal();
    element.querySelector<HTMLElement>("[data-dialog-initial-focus]")?.focus();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  return <dialog ref={dialog} aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}
    className={cn("max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-auto rounded-ui-overlay border glass-surface p-0 text-ink shadow-ui-overlay backdrop:bg-scrim",
      placement === "bottom" ? "mx-auto mt-auto mb-0 w-full rounded-b-none pb-[env(safe-area-inset-bottom)]" :
        placement === "side" ? "dialog-side fixed inset-y-0 end-0 start-auto m-0 h-dvh max-h-dvh w-full max-w-md rounded-none" : "m-auto")}
    onKeyDown={cycleTabFocus}
    onCancel={(event) => { event.preventDefault(); if (dismissible) onOpenChange(false); }}
    onClose={(event) => { if (open && !event.currentTarget.open) onOpenChange(false); }}
    onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
    onClick={(event) => {
      if (dismissible && pressedBackdrop.current && event.target === event.currentTarget) onOpenChange(false);
      pressedBackdrop.current = false;
    }}>
    <div className="p-ui-overlay">
      <div className="flex items-start justify-between gap-3">
        <h2 id={`${id}-title`} className="text-ui-title font-semibold">{title}</h2>
        <Button size="sm" variant="ghost" disabled={!dismissible} onClick={() => onOpenChange(false)}>Close</Button>
      </div>
      {description && <p id={`${id}-description`} className="mt-2 text-sm text-ink-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </div>
  </dialog>;
}
