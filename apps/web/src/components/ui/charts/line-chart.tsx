"use client";

import { useId } from "react";
import { ChartFrame, type ChartDatum } from "./chart-frame";

export type LineDatum = ChartDatum & { position?: number };

export function AreaChart({ label, data, maximum }: { label: string; data: LineDatum[]; maximum: number }) {
  return <LineChart label={label} data={data} maximum={maximum} />;
}

export function Sparkline({ label, data }: { label: string; data: LineDatum[] }) {
  return <LineChart label={label} data={data} maximum={Math.max(1, ...data.map(({ value }) => value ?? 0))} compact />;
}

function LineChart({ label, data, maximum, compact = false }: {
  label: string; data: LineDatum[]; maximum: number; compact?: boolean;
}) {
  const clip = useId();
  const points = data.flatMap((datum, index) => datum.value === null ? [] : [{
    ...datum,
    x: data.length === 1 ? 50 : 6 + 88 * (datum.position ?? index / (data.length - 1)),
    y: 84 - 68 * datum.value / maximum,
  }]);
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");
  const crowded = points.some((point, index) => points.slice(index + 1)
    .some((next) => Math.abs(next.x - point.x) < 10 && Math.abs(next.y - point.y) < 24));
  return <ChartFrame label={label} data={data} points={points} compact={compact} inlineControls={crowded} geometry={<>
    <defs><clipPath id={clip}><rect width="100" height="100" className="chart-draw" /></clipPath></defs>
    {(compact ? [84] : [16, 50, 84]).map((y) => <line key={y} x1="6" x2="94" y1={y} y2={y}
      className="stroke-border-strong" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />)}
    {points.length > 1 && <g clipPath={`url(#${clip})`}>
      {!compact && <polygon points={`${points[0].x},84 ${line} ${points.at(-1)?.x},84`} className="fill-tint" />}
      <polyline points={line} fill="none" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-link" />
    </g>}
    {crowded && points.map(({ x, y }, index) => <circle key={index} cx={x} cy={y} r="1.4" className="fill-link" />)}
  </>} />;
}
