// Libraries
import { KeyboardEvent, PointerEvent, ReactNode, useRef, useState } from "react";

// State
import { eur } from "@/lib/format";
import { cn } from "@/lib/utils";
import { intlLocale, useT } from "@/lib/i18n";

interface AreaChartProps {
  // Oldest first; fewer than two points draw nothing
  points: number[];
  // The day of each point (timestamps): with them the chart can be inspected, a point at a time
  dates?: number[];
  // How a value reads in the inspector; euros by default
  format?: (value: number) => string;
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

const dateLabel = (timestamp: number) => {
  const d = new Date(timestamp);
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(intlLocale(), thisYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
};

// The price and value charts of the design: a line over a tinted area, scaled to the space it is given.
// With dates, pointing at the chart (mouse, finger, or the arrow keys once focused) shows the value and day of the nearest point.
const AreaChart = ({ points, dates, format = eur, tone = "gain", guides = [0.25, 0.5, 0.75], cursor, endDot, className, children }: AreaChartProps) => {
  const [inspected, setInspected] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const t = useT();
  if (points.length < 2) return null;

  const last = points.length - 1;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const x = (i: number) => (i / last) * W;
  const y = (v: number) => H - BOTTOM - ((v - min) / (max - min || 1)) * (H - TOP - BOTTOM);
  const line = points.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ");
  const at = (i: number) => ({ left: `${(x(i) / W) * 100}%`, top: `${(y(points[i]) / H) * 100}%` });

  const inspectable = !!dates && dates.length === points.length;
  const onPointer = (e: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / (rect.width || 1)));
    setInspected(Math.round(ratio * last));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, Home: -last, End: last } as Record<string, number>)[e.key];
    if (step !== undefined) {
      e.preventDefault();
      setInspected((i) => Math.min(last, Math.max(0, (i ?? last) + step)));
    } else if (e.key === "Escape") setInspected(null);
  };

  const shown = inspectable && inspected !== null && inspected <= last ? inspected : null;
  // Near the edges the label opens inwards; over a high point it moves to the bottom
  const side = shown === null ? 0 : shown / last;
  const high = shown !== null && y(points[shown]) < H * 0.45;

  return (
    <div
      ref={box}
      className={cn("relative", inspectable && "cursor-crosshair touch-pan-y select-none outline-none rounded-sm focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-4", className)}
      {...(inspectable && {
        tabIndex: 0,
        role: "group",
        "aria-label": t.common.chartHint,
        onPointerMove: onPointer,
        onPointerDown: onPointer,
        onPointerLeave: () => setInspected(null),
        onKeyDown: onKey,
        onBlur: () => setInspected(null),
      })}
    >
      <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 block overflow-visible">
        {guides.map((g) => (
          <line key={g} x1="0" y1={g * H} x2={W} y2={g * H} style={{ stroke: "rgb(var(--cm-line))" }} strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={`${line} L${W},${H} L0,${H} Z`} fill={tone === "gain" ? "oklch(0.52 0.13 155 / 0.10)" : "oklch(0.55 0.16 27 / 0.10)"} />
        <path d={line} fill="none" style={{ stroke: "rgb(var(--cm-chart))" }} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {cursor !== undefined && cursor < last && (
        <>
          <div className="absolute inset-y-0 right-0 border-l border-dashed border-ink-muted bg-ink/5" style={{ left: at(cursor).left }} />
          <div className="absolute w-3 h-3 -mt-1.5 -ml-1.5 rounded-full bg-chart shadow-[0_0_0_4px_var(--dot-ring,rgb(var(--cm-paper))),0_0_0_5px_rgb(var(--cm-line))]" style={at(cursor)} />
        </>
      )}
      {endDot && (cursor === undefined || cursor === last) && (
        // Ringed in the colour behind the chart (--dot-ring, paper unless the chart's parent sets it), then the line colour
        <div className="absolute w-2.5 h-2.5 -mt-[5px] -ml-[5px] rounded-full bg-chart shadow-[0_0_0_4px_var(--dot-ring,rgb(var(--cm-paper))),0_0_0_5px_rgb(var(--cm-line))]" style={at(last)} />
      )}
      {children}

      {/* The inspected point: a guide down to it, a dot on it, its value and day at the top of the chart */}
      {shown !== null && (
        <>
          <div className="absolute inset-y-0 w-px pointer-events-none bg-ink-muted/60" style={{ left: at(shown).left }} />
          <div className="absolute w-3 h-3 -mt-1.5 -ml-1.5 rounded-full pointer-events-none bg-chart shadow-[0_0_0_3px_rgb(var(--cm-paper))]" style={at(shown)} />
          <div
            className={cn(
              "absolute z-10 px-2.5 py-1.5 rounded-lg border border-line bg-paper shadow-[0_4px_14px_rgba(0,0,0,.12)] pointer-events-none whitespace-nowrap",
              high ? "bottom-0" : "top-0",
              side < 0.12 ? "translate-x-0" : side > 0.88 ? "-translate-x-full" : "-translate-x-1/2"
            )}
            style={{ left: at(shown).left }}
          >
            <div className="font-geist-mono text-[13px] font-medium text-ink">{format(points[shown])}</div>
            <div className="text-[11px] text-ink-muted">{dateLabel(dates![shown])}</div>
          </div>
        </>
      )}
      {inspectable && (
        <span role="status" className="sr-only">
          {shown !== null ? `${format(points[shown])}, ${dateLabel(dates![shown])}` : ""}
        </span>
      )}
    </div>
  );
};

export default AreaChart;
