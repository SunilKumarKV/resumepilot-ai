"use client";

import { useRef, useState, type MouseEvent, type PointerEvent, type ReactNode, type TouchEvent } from "react";
import { Button } from "./button";
import { Dialog } from "./dialog";

export function isMobileWorkspace() {
  return matchMedia("(max-width: 767px)").matches;
}

export function useSwipeAction(open: () => void) {
  const start = useRef<{ x: number; y: number }>(null);
  return {
    onTouchStart(event: TouchEvent) {
      start.current = null;
      if (!isMobileWorkspace() || event.touches.length !== 1 ||
          (event.target instanceof Element && event.target.closest("button, a, input, select, textarea, summary, label"))) return;
      start.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd(event: TouchEvent) {
      const initial = start.current;
      start.current = null;
      if (!initial || event.touches.length || event.changedTouches.length !== 1) return;
      const { clientX, clientY } = event.changedTouches[0];
      const width = Math.abs(clientX - initial.x);
      if (width >= 56 && width > 1.5 * Math.abs(clientY - initial.y)) open();
    },
  };
}

// Some touch browsers omit the synthetic click immediately after a swipe.
export function useTouchActivation() {
  const start = useRef<{ id: number; x: number; y: number }>(null);
  const fallback = useRef<number>(undefined);
  return (open: () => void, onClick?: (event: MouseEvent<HTMLElement>) => void) => ({
    onClick(event: MouseEvent<HTMLElement>) {
      window.clearTimeout(fallback.current);
      if (onClick) onClick(event);
      else open();
    },
    onPointerDown(event: PointerEvent) {
      start.current = event.pointerType === "touch" && event.isPrimary && isMobileWorkspace()
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : null;
    },
    onPointerCancel() { start.current = null; },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const initial = start.current;
      start.current = null;
      if (initial?.id === event.pointerId &&
          Math.hypot(event.clientX - initial.x, event.clientY - initial.y) < 10) {
        const trigger = event.currentTarget;
        // Let the browser dispatch the click before opening a modal over its target.
        window.clearTimeout(fallback.current);
        fallback.current = window.setTimeout(() => {
          if (!trigger.isConnected || document.querySelector("dialog[open]")) return;
          trigger.focus({ preventScroll: true });
          open();
        }, 120);
      }
    },
  });
}

export function MobileFilters({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const touchActivation = useTouchActivation();
  return <div className="md:hidden">
    <Button {...touchActivation(() => setOpen(true))} variant="secondary" aria-haspopup="dialog">{title}</Button>
    {open && <Dialog open onOpenChange={setOpen} title={title} placement="bottom">
      <div className="space-y-3">{children}</div>
    </Dialog>}
  </div>;
}
