"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./button";

export function Dialog({ open, onOpenChange, title, description, children, dismissible = true }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; dismissible?: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [open]);

  return <dialog ref={dialog} aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-auto rounded-xl border border-border bg-surface p-0 text-ink shadow-xl backdrop:bg-scrim"
    onCancel={(event) => { event.preventDefault(); if (dismissible) onOpenChange(false); }}
    onClose={(event) => { if (open && !event.currentTarget.open) onOpenChange(false); }}
    onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
    onClick={(event) => {
      if (dismissible && pressedBackdrop.current && event.target === event.currentTarget) onOpenChange(false);
      pressedBackdrop.current = false;
    }}>
    <div className="p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 id={`${id}-title`} className="text-xl font-semibold">{title}</h2>
        <Button size="sm" variant="ghost" disabled={!dismissible} onClick={() => onOpenChange(false)}>Close</Button>
      </div>
      {description && <p id={`${id}-description`} className="mt-2 text-sm text-ink-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </div>
  </dialog>;
}
