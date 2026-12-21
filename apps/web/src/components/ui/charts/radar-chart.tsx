import { ChartFrame, type ChartDatum } from "./chart-frame";

function coordinates(index: number, count: number, radius: number) {
  const angle = index * 2 * Math.PI / count - Math.PI / 2;
  return { x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) };
}

export function RadarChart({ label, axes }: { label: string; axes: ChartDatum[] }) {
  const ring = (radius: number) => axes.map((_, index) => {
    const { x, y } = coordinates(index, axes.length, radius);
    return `${x},${y}`;
  }).join(" ");
  const points = axes.flatMap((axis, index) => axis.value === null ? [] : [{
    ...axis, ...coordinates(index, axes.length, 37 * axis.value / 100),
  }]);
  return <ChartFrame label={label} data={axes} points={points} square inlineControls geometry={<>
    {[18.5, 37].map((radius) => <polygon key={radius} points={ring(radius)} fill="none"
      className="stroke-border-strong" vectorEffect="non-scaling-stroke" />)}
    {axes.map(({ label: axisLabel, value }, index) => {
      const { x, y } = coordinates(index, axes.length, 37);
      return <line key={axisLabel} x1="50" y1="50" x2={x} y2={y} className="stroke-border-strong"
        strokeDasharray={value === null ? "2 3" : undefined} vectorEffect="non-scaling-stroke" />;
    })}
    {points.length >= 3 && points.length === axes.length && <polygon
      points={points.map(({ x, y }) => `${x},${y}`).join(" ")}
      className="fill-tint stroke-link" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    {points.length < axes.length && points.map(({ label: axisLabel, x, y }) => <line key={axisLabel}
      x1="50" y1="50" x2={x} y2={y} className="stroke-link" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
    {points.map(({ label: axisLabel, x, y }) => <circle key={axisLabel} cx={x} cy={y} r="2" className="fill-link" />)}
  </>} />;
}
