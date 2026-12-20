import type { CSSProperties } from "react";

export function ValueMeter({ label, value, maximum }: { label: string; value: number; maximum: number }) {
  if (maximum <= 0) return null;
  const bounded = Math.min(maximum, Math.max(0, value));
  return <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={maximum} aria-valuenow={bounded}
    className="h-2 overflow-hidden rounded-full border border-border-strong bg-surface">
    <div aria-hidden="true" className="value-meter-fill h-full w-full origin-left rounded-full bg-link"
      style={{ "--meter-fill": bounded / maximum } as CSSProperties} />
  </div>;
}
