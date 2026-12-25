import { useId } from "react";
import type { TrendPoint } from "@/lib/admin/dashboard";
import { monotonePath } from "./analytics/chart-math";

/** Metric colour identity — drives the icon tile tint + top accent strip.
 *  "ok" / "warn" / "crit" / "unknown" are THRESHOLD accents (good / attention
 *  / bad / no-data), for a KPI whose colour communicates a state rather than
 *  a fixed metric identity — e.g. search-insights' zero-result-rate card,
 *  which must read as "bad" when it rises, unlike the four engagement
 *  measures where "up" is always good news. */
export type KpiAccent =
  | "visitors"
  | "views"
  | "reader"
  | "downloads"
  | "brand"
  | "gold"
  | "emerald"
  | "ok"
  | "warn"
  | "crit"
  | "unknown";

/** The shared, validated series palette (app/admin.css). A card's spark line
 *  is the same hue as that metric's line in the graph below it. */
const ACCENT_COLOR: Record<KpiAccent, string> = {
  visitors: "var(--ptec-series-visitors)",
  views: "var(--ptec-series-views)",
  reader: "var(--ptec-series-reader)",
  downloads: "var(--ptec-series-downloads)",
  brand: "var(--ptec-brand)",
  gold: "var(--ptec-series-downloads-ink)",
  emerald: "var(--ptec-success)",
  ok: "var(--ptec-success)",
  warn: "var(--ptec-amber)",
  crit: "var(--ptec-danger)",
  unknown: "var(--dash-ink-decorative)",
};

/**
 * Decorative mini trend (the KPI card carries the accessible numbers). Pure
 * SVG, no client JS — a metric-tinted stroke over a faint area fill, with the
 * latest bucket marked so the eye lands on "where it is now" rather than on
 * the middle of the line. The end dot wears a ring in the card colour so it
 * stays legible where the line runs into it.
 */
export default function SparkLine({
  points,
  accent = "brand",
  width = 74,
  height = 32,
  fluid = false,
}: {
  points: TrendPoint[];
  accent?: KpiAccent;
  width?: number;
  height?: number;
  /** Stretch to the container's width (the Overview's KPI cards). The line
   *  keeps its stroke width however far it is stretched, and the end dot is
   *  left out — a circle in a non-uniformly scaled viewBox is an ellipse. */
  fluid?: boolean;
}) {
  const gradId = useId();
  const color = ACCENT_COLOR[accent];
  const max = Math.max(1, ...points.map((p) => p.value));
  // The end dot is drawn ON the last point, so the plot stops short of the
  // right edge — otherwise the marker (and its ring) is clipped in half by the
  // viewBox.
  const endInset = 4;
  const plotW = Math.max(1, width - endInset);
  const stepX = points.length > 1 ? plotW / (points.length - 1) : plotW;
  const coords = points.map((p, i) => ({
    x: i * stepX,
    y: height - 2 - (p.value / max) * (height - 4),
  }));
  const line = monotonePath(coords);
  const area = `${line} L${plotW.toFixed(1)},${height} L0,${height} Z`;

  return (
    <svg
      width={fluid ? "100%" : width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={fluid ? "none" : undefined}
      aria-hidden="true"
      className={fluid ? "block" : "shrink-0"}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.16" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} stroke="none" />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect={fluid ? "non-scaling-stroke" : undefined}
      />
      {!fluid && coords.length > 0 && (
        <circle
          cx={coords[coords.length - 1].x}
          cy={coords[coords.length - 1].y}
          r="2.6"
          fill={color}
          stroke="var(--dash-surface)"
          strokeWidth="1.5"
          paintOrder="stroke"
        />
      )}
    </svg>
  );
}
