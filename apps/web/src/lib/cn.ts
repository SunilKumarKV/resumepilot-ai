import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["ui-small", "ui-body", "ui-lead", "ui-title", "ui-display"],
      spacing: ["ui-compact", "ui-inline", "ui-control", "ui-panel", "ui-overlay"],
      radius: ["ui-control", "ui-panel", "ui-overlay", "ui-pill"],
      shadow: ["ui-low", "ui-raised", "ui-overlay"],
    },
  },
});

export function cn(...values: ClassValue[]) {
  return merge(clsx(values));
}
