import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

const tones = {
  neutral: "bg-surface-muted text-ink",
  accent: "bg-accent text-on-accent",
  danger: "bg-danger-surface text-danger",
  warning: "bg-surface-muted text-warning",
};

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return <span {...props} className={cn("inline-flex max-w-full rounded-ui-pill px-2.5 py-ui-compact text-xs font-semibold", tones[tone], className)} />;
}
