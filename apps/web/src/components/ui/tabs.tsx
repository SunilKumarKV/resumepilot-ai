"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "../../lib/cn";

type Tab = { value: string; label: ReactNode; content: ReactNode };

export function Tabs({ label, items, defaultValue, selectedValue, onSelect }: { label: string; items: Tab[]; defaultValue?: string; selectedValue?: string; onSelect?: (value: string) => void }) {
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const active = Math.max(0, items.findIndex((item) => item.value === (selectedValue ?? value)));

  function select(next: string) {
    setValue(next);
    onSelect?.(next);
  }

  function navigate(event: KeyboardEvent, index: number) {
    const last = items.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = index === 0 ? last : index - 1; break;
      case "ArrowRight": next = index === last ? 0 : index + 1; break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      default: return;
    }
    event.preventDefault();
    select(items[next].value);
    buttons.current[next]?.focus();
  }

  return <>
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-border pb-2">
      {items.map((item, index) => <button key={item.value} type="button" role="tab"
        id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`}
        tabIndex={index === active ? 0 : -1} aria-selected={index === active}
        ref={(element) => { buttons.current[index] = element; }}
        onClick={() => select(item.value)} onKeyDown={(event) => navigate(event, index)}
        className={cn("min-h-11 min-w-11 lg:min-h-10 rounded-ui-control px-ui-control text-ui-small font-semibold", index === active ? "bg-brand text-on-brand shadow-ui-low" : "hover:bg-surface-hover")}>
        {item.label}
      </button>)}
    </div>
    {items.map((item, index) => <div key={item.value} role="tabpanel" tabIndex={0} hidden={index !== active}
      id={`${id}-panel-${index}`} aria-labelledby={`${id}-tab-${index}`} className="pt-3 focus-visible:outline-3 focus-visible:outline-focus">
      {item.content}
    </div>)}
  </>;
}
