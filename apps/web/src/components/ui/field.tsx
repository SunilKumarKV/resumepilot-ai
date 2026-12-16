import { cloneElement, useId, type ReactElement, type ReactNode } from "react";

type Control = { id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling" };

export function Field({ label, hint, error, children }: {
  label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactElement<Control>;
}) {
  const fallback = useId();
  const id = children.props.id ?? fallback;
  const describedBy = [children.props["aria-describedby"], hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return <div className="min-w-0">
    <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
    {cloneElement(children, { id, "aria-describedby": describedBy || undefined, "aria-invalid": error ? true : children.props["aria-invalid"] })}
    {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-ink-muted">{hint}</p>}
    {error && <p id={`${id}-error`} className="mt-1 text-sm text-danger">{error}</p>}
  </div>;
}
