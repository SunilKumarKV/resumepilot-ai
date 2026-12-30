import { cn } from "../../lib/cn";

const variants = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  secondary: "border border-field-border bg-surface text-ink hover:bg-surface-hover",
  accent: "bg-accent bg-[image:var(--accent-gradient)] text-on-accent hover:bg-accent-hover hover:bg-none",
  ghost: "text-ink hover:bg-surface-hover",
  danger: "bg-danger text-on-danger hover:bg-danger/85",
};
const sizes = {
  sm: "min-h-11 min-w-11 lg:min-h-9 px-ui-control py-1.5 text-ui-small",
  md: "min-h-11 min-w-11 lg:min-h-10 px-ui-panel py-ui-inline text-ui-small",
  lg: "min-h-12 px-ui-overlay py-2.5 text-ui-body",
};

export type ButtonStyleOptions = {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
};

export function buttonStyles({ variant = "primary", size = "md", className }: ButtonStyleOptions = {}) {
  return cn("ui-button-motion inline-flex items-center justify-center gap-ui-inline rounded-ui-control font-semibold disabled:cursor-not-allowed disabled:opacity-60",
    variants[variant], sizes[size], className);
}

export const inputStyles = "mt-1 min-h-11 lg:min-h-0 w-full min-w-0 rounded-ui-control border border-field-border bg-surface px-ui-control py-ui-inline text-ink-strong placeholder:text-ink-muted aria-invalid:border-danger disabled:opacity-60";
