import { ChartFrame, type ChartDatum } from "./chart-frame";

export function FunnelChart({ label, steps }: { label: string; steps: ChartDatum[] }) {
  const rows = steps.map((step, index) => ({ ...step, y: 100 * (index + 0.5) / steps.length }));
  const points = rows.flatMap(({ value, ...row }) => value === null ? [] : [{ ...row, value, x: 50 + value * 0.4 }]);
  return <ChartFrame label={label} data={steps} points={points} geometry={<>
    {rows.map(({ label: stepLabel, value, y }) => {
      const width = value === null ? 0 : value * 0.8;
      return <g key={stepLabel}>
        <rect x="10" y={y - 8} width="80" height="16" rx="3" className="fill-surface-muted stroke-border-strong"
          strokeDasharray={value === null ? "2 3" : undefined} vectorEffect="non-scaling-stroke" />
        {value !== null && <rect x={50 - width / 2} y={y - 8} width={width} height="16" rx="3" className="fill-link" />}
      </g>;
    })}
  </>} />;
}
