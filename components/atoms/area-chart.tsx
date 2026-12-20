import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface AreaChartProps {
  // Oldest first; fewer than two points draw nothing
  points: number[];
  // Tinted fill under the line: gain (green) or loss (red)
  tone?: "gain" | "loss";
  // Dashed guides, as fractions of the height from the top
  guides?: number[];
  // Day under the cursor (index in points): shades what follows and marks it with a dot
  cursor?: number;
  // A dot on the last point
  endDot?: boolean;
  className?: string;
  // Labels drawn over the chart, e.g. its high and low
  children?: ReactNode;
}

const W = 1000;
const H = 280;
// Room above the highest and below the lowest point
const TOP = 25;
const BOTTOM = 30;

// The price and value charts of the design: a line over a tinted area, scaled to the space it is given.
const AreaChart = ({ points, tone = "gain", guides = [0.25, 0.5, 0.75], cursor, endDot, className, children }: AreaChartProps) => {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => H - BOTTOM - ((v - min) / (max - min || 1)) * (H - TOP - BOTTOM);
  const line = points.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ");
  const at = (i: number) => ({ left: `${(x(i) / W) * 100}%`, top: `${(y(points[i]) / H) * 100}%` });

  return (
    <div className={cn("relative", className)}>
      <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 block overflow-visible">
        {guides.map((g) => (
          <line key={g} x1="0" y1={g * H} x2={W} y2={g * H} style={{ stroke: "rgb(var(--cm-line))" }} strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={`${line} L${W},${H} L0,${H} Z`} fill={tone === "gain" ? "oklch(0.52 0.13 155 / 0.10)" : "oklch(0.55 0.16 27 / 0.10)"} />
        <path d={line} fill="none" style={{ stroke: "rgb(var(--cm-chart))" }} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {cursor !== undefined && cursor < points.length - 1 && (
        <>
          <div className="absolute inset-y-0 right-0 border-l border-dashed border-ink-muted bg-ink/5" style={{ left: at(cursor).left }} />
          <div className="absolute w-3 h-3 -mt-1.5 -ml-1.5 rounded-full bg-chart shadow-[0_0_0_4px_rgb(var(--cm-paper)),0_0_0_5px_rgb(var(--cm-line))]" style={at(cursor)} />
        </>
      )}
      {endDot && (cursor === undefined || cursor === points.length - 1) && (
        <div className="absolute w-2.5 h-2.5 -mt-[5px] -ml-[5px] rounded-full bg-chart shadow-[0_0_0_5px_oklch(0.52_0.13_155/0.18)]" style={at(points.length - 1)} />
      )}
      {children}
    </div>
  );
};

export default AreaChart;
