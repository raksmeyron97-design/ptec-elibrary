import type { CSSProperties, ReactNode } from "react";
import type { TrendInfo } from "@/lib/admin/dashboard-shared";
import type { TrendPoint } from "@/lib/admin/dashboard";
import type { KpiAccent } from "./SparkLine";
import InfoTip from "./InfoTip";
import SparkLine from "./SparkLine";

/** "+49%" in green or "−6%" in red: the sign says it, the colour repeats it. */
export function Change({ trend }: { trend: TrendInfo | null | undefined }) {
  if (!trend || trend.mode === "hidden") return null;
  const tone = trend.direction === "up" ? "dash-up" : trend.direction === "down" ? "dash-down" : "dash-small";
  return <span className={tone}>{trend.value}</span>;
}

/** How far along something is, 0 to 100, with a tick where a warning starts. */
export function Meter({ pct, warnAt, color }: { pct: number; warnAt?: number; color?: string }) {
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  return (
    <span className="dash-meter" style={{ "--c": color } as CSSProperties} aria-hidden="true">
      {pct > 0 && <i style={{ width: `${clamp(pct)}%` }} />}
      {warnAt !== undefined && <b style={{ left: `${clamp(warnAt)}%` }} />}
    </span>
  );
}

/**
 * A headline number: its name, the figure, and one mark under it, either the
 * period's line or a meter. `tone` colours a figure that crossed a threshold
 * and `toneLabel` says so in words.
 */
export default function Figure({
  name,
  value,
  definition,
  trend,
  spark,
  accent = "views",
  meter,
  note,
  tone,
  toneLabel,
}: {
  name: string;
  value: string;
  definition?: string;
  trend?: TrendInfo | null;
  spark?: TrendPoint[] | null;
  accent?: KpiAccent;
  meter?: { pct: number; warnAt?: number; color?: string } | null;
  note?: ReactNode;
  tone?: "warn" | "crit";
  toneLabel?: string;
}) {
  return (
    <div className="dash-figure" data-tone={tone}>
      <div className="dash-figure-name">
        <span>{name}</span>
        {definition && <InfoTip label={name} text={definition} />}
      </div>
      <p className="dash-figure-num">
        {value}
        <Change trend={trend} />
        {toneLabel && <span className="sr-only">{toneLabel}</span>}
      </p>
      <div className="dash-figure-mark">
        {meter ? (
          <Meter {...meter} />
        ) : spark && spark.length > 1 ? (
          <SparkLine points={spark} accent={accent} height={32} fluid />
        ) : null}
      </div>
      {note && <p className="dash-small">{note}</p>}
    </div>
  );
}
