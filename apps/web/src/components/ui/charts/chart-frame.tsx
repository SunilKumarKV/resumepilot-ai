"use client";

import { useState, type ReactNode } from "react";

export type ChartDatum = {
  label: string;
  value: number | null;
  display: string;
};

export type ChartPoint = ChartDatum & { x: number; y: number };

export function ChartFrame({ label, data, points, geometry, square = false, compact = false, inlineControls = false }: {
  label: string;
  data: ChartDatum[];
  points: ChartPoint[];
  geometry: ReactNode;
  square?: boolean;
  compact?: boolean;
  inlineControls?: boolean;
}) {
  const [hover, setHover] = useState<number>();
  const [focus, setFocus] = useState<number>();
  const [dismissed, setDismissed] = useState(false);
  const active = dismissed ? undefined : hover ?? focus;
  const shown = active === undefined ? undefined : points[active];

  const controls = points.map(({ label: pointLabel, display, x, y }, index) => (
    <button key={index} type="button" aria-label={`${pointLabel}: ${display}`}
      onPointerEnter={() => { setHover(index); setDismissed(false); }}
      onFocus={() => { setHover(undefined); setFocus(index); setDismissed(false); }}
      onBlur={() => setFocus(undefined)}
      onClick={() => { setFocus(index); setDismissed(false); }}
      className={inlineControls
        ? "min-h-7 max-w-full wrap-anywhere rounded-ui-control border border-border-strong px-2 text-xs"
        : "absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"}
      style={inlineControls ? undefined : { left: `${x}%`, top: `${y}%` }}>
      {inlineControls ? `${pointLabel}: ${display}` : <span aria-hidden="true" className="size-2 rounded-full border border-surface bg-link" />}
    </button>
  ));

  return <div className="my-3 min-w-0" role="group" aria-label={label}
    onPointerLeave={() => setHover(undefined)}
    onKeyDown={(event) => { if (event.key === "Escape") setDismissed(true); }}>
    <div className={`relative mx-auto w-full ${square ? "aspect-square max-w-52" : compact ? "h-16" : "h-32"}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"
        className="absolute inset-0 h-full w-full overflow-visible">{geometry}</svg>
      {!inlineControls && controls}
    </div>
    {inlineControls && <div className="mt-2 flex flex-wrap gap-2">{controls}</div>}
    <div className="mt-1 min-h-10 text-sm">
      {shown && <span role="tooltip" className="inline-block max-w-full wrap-anywhere rounded-ui-control bg-ink px-2 py-1 text-surface">
        {shown.label}: {shown.display}
      </span>}
    </div>
    <div className="sr-only">
      <table>
        <caption>{label} data</caption>
        <thead><tr><th scope="col">Label</th><th scope="col">Value</th></tr></thead>
        <tbody>{data.map(({ label: datumLabel, display }, index) => <tr key={index}>
          <th scope="row">{datumLabel}</th><td>{display}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}
