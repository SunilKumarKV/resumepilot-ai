"use client";

import { cloneElement, useEffect, useId, useState, type ReactElement } from "react";

export function Tooltip({ children, text }: {
  children: ReactElement<{ "aria-describedby"?: string }>; text: string;
}) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const open = (hovered || focused) && !dismissed;

  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") setDismissed(true);
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [open]);

  return <span className="relative inline-flex max-w-full"
    onPointerEnter={() => { setHovered(true); setDismissed(false); }} onPointerLeave={() => setHovered(false)}
    onFocus={() => { setFocused(true); setDismissed(false); }} onBlur={() => setFocused(false)}>
    {cloneElement(children, { "aria-describedby": [children.props["aria-describedby"], id].filter(Boolean).join(" ") })}
    <span id={id} role="tooltip" hidden={!open}
      className="absolute start-0 top-full z-20 w-max max-w-[min(14rem,75vw)] pt-1 text-sm font-medium">
      <span className="block rounded-lg bg-ink px-3 py-2 text-surface shadow-md">{text}</span>
    </span>
  </span>;
}
