"use client";

import { useCallback, type ReactNode } from "react";

const pending = new Map<string, HTMLElement>();

export function LoadingSnapshot({ title, children }: { title: string; children: ReactNode }) {
  const snapshot = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    pending.set(title, node);
    return () => {
      window.setTimeout(() => {
        if (pending.get(title) === node) pending.delete(title);
      }, 250);
    };
  }, [title]);

  return <div ref={snapshot} aria-hidden="true">{children}</div>;
}

export function LoadingCrossfade({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  const crossfade = useCallback((overlay: HTMLDivElement | null) => {
    if (!overlay) return;
    const snapshot = pending.get(title);
    pending.delete(title);
    if (!snapshot || document.documentElement.dataset.motion === "reduce" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    overlay.append(snapshot.cloneNode(true));
    const frame = overlay.parentElement;
    frame?.setAttribute("data-loading-crossfade", "");
    function clear() {
      overlay?.replaceChildren();
      frame?.removeAttribute("data-loading-crossfade");
    }

    const timer = window.setTimeout(clear, 300);
    return () => { clearTimeout(timer); clear(); };
  }, [title]);

  return <div className="relative">
    <div data-loading-content className={className}>{children}</div>
    <div data-loading-overlay aria-hidden="true" inert ref={crossfade} />
  </div>;
}
