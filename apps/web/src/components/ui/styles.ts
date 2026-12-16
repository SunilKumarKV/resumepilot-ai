import { cn } from "../../lib/cn";

const variants = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  secondary: "border border-field-border bg-surface text-ink hover:bg-surface-hover",
  accent: "bg-accent text-on-accent hover:bg-accent-hover",
  ghost: "text-ink hover:bg-surface-hover",
  danger: "bg-danger text-on-danger hover:bg-danger/85",
};
const sizes = {
  sm: "min-h-9 px-3 py-1.5 text-sm",
  md: "min-h-10 px-4 py-2 text-sm",
  lg: "min-h-12 px-5 py-2.5 text-base",
};

export type ButtonStyleOptions = {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
};

export function buttonStyles({ variant = "primary", size = "md", className }: ButtonStyleOptions = {}) {
  return cn("inline-flex items-center justify-center gap-2 rounded-lg font-semibold disabled:cursor-not-allowed disabled:opacity-60",
    variants[variant], sizes[size], className);
}

export const inputStyles = "mt-1 w-full min-w-0 rounded-lg border border-field-border bg-surface px-3 py-2 text-ink-strong placeholder:text-ink-muted aria-invalid:border-danger disabled:opacity-60";
