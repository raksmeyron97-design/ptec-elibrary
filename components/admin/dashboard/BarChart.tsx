"use client";

import { useState, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useContainerWidth, AXIS_TEXT, ChartGrid } from "./chart-utils";
import { averageOf, dateTimeFormat, middayOf, numberFormat } from "./formatters";

/** A four-step axis on round numbers (1, 2, 2.5 or 5 × a power of ten), so
 *  the gridlines read 25 / 50 / 75 / 100 rather than 22 / 44 / 66 / 88. */
function niceStep(max: number): number {
  const raw = Math.max(1, max) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10;
  return Math.max(1, unit * pow);
}

/** A bar with only its TOP corners rounded: it stands on the baseline, or on
 *  the segment below it. */
function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export type BarPoint = {
  date: string;
  value: number;
  /** The part of `value` drawn on top in the second colour. */
  top?: number;
};

/**
 * One bar per bucket, on zero.
 *
 * With `topLabel` the bar is a stack, so the volume and the share read off one
 * mark (searches, and the ones that found nothing). Without it the bars are
 * pale and the best bucket alone is navy.
 *
 * Hover or arrow keys read a bucket; the data table stays available for
 * anyone who wants the rows.
 */
export default function BarChart({
  points,
  granularity,
  label,
  baseLabel,
  topLabel,
  summary,
  empty,
}: {
  points: BarPoint[];
  granularity: "hour" | "day";
  /** What the whole bar counts. */
  label: string;
  /** With `topLabel`: what the lower segment counts. */
  baseLabel?: string;
  topLabel?: string;
  /** The period in one sentence, for screen readers and under the chart. */
  summary?: string;
  empty: string;
}) {
  const t = useTranslations("adminDashboard.searchAi");
  const tChart = useTranslations("adminDashboard.engagement");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const dayFormat = dateTimeFormat(locale, { month: "short", day: "numeric" });
  const bucket = (key: string) => (granularity === "hour" ? key.slice(11) : dayFormat.format(middayOf(key)));
  const [ref, width] = useContainerWidth(760);
  const [active, setActive] = useState<number | null>(null);

  const total = points.reduce((sum, p) => sum + p.value, 0);
  if (total === 0) return <p className="dash-none">{empty}</p>;

  const stacked = topLabel !== undefined;
  const best = points.reduce((at, p, i) => (p.value > points[at].value ? i : at), 0);

  const height = 268;
  const padLeft = 40;
  const padRight = 2;
  const padTop = 12;
  const padBottom = 34;
  const innerW = Math.max(50, width - padLeft - padRight);
  const innerH = height - padTop - padBottom;

  const step = niceStep(points[best].value);
  const maxVal = step * 4;
  const y = (v: number) => padTop + innerH - (v / maxVal) * innerH;
  const slot = innerW / points.length;
  const barW = Math.max(2, Math.min(44, slot * 0.72));
  const cx = (i: number) => padLeft + slot * (i + 0.5);

  const ticks = [0, 1, 2, 3, 4].map((k) => ({ v: k * step, y: y(k * step) }));
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(innerW / 110))));

  const rowsOf = (p: BarPoint) =>
    stacked
      ? [
          { name: baseLabel ?? label, value: p.value - (p.top ?? 0), color: "var(--dash-blue)" },
          { name: topLabel, value: p.top ?? 0, color: "var(--ptec-accent)" },
        ]
      : [{ name: label, value: p.value, color: "var(--dash-blue)" }];

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const last = points.length - 1;
    setActive((cur) => {
      if (e.key === "Home") return 0;
      if (e.key === "End") return last;
      const from = cur ?? last;
      return Math.min(last, Math.max(0, from + (e.key === "ArrowRight" ? 1 : -1)));
    });
  };

  const read = active === null ? null : points[active];
  // Past the middle the readout opens to the left of its bar, so the last
  // days never open a box off the edge of the page. A phone has no room on
  // either side: there it slides across with the bar.
  const readoutX = active === null ? 0 : cx(active);
  const shift =
    width < 560 ? `${(-100 * readoutX) / width}%` : readoutX > width / 2 ? "calc(-100% - 12px)" : "12px";

  return (
    <div>
      <div className="dash-plot-facts">
        <div>
          <span>
            {tChart("average", { grain: granularity })} <b>{averageOf(total, points.length, nf)}</b>
          </span>
          <span>
            {tChart("best", { grain: granularity })} <b>{nf.format(points[best].value)}</b>, {bucket(points[best].date)}
          </span>
        </div>
        {stacked && (
          <div aria-hidden="true">
            {rowsOf(points[0]).map((row) => (
              <span key={row.name} className="dash-key">
                <i style={{ background: row.color }} />
                {row.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Focusable so the arrow keys can walk the bars; the live region reads
          the current one out. */}
      <div
        ref={ref}
        className="relative"
        tabIndex={0}
        role="group"
        aria-label={`${summary ?? label}. ${t("trendKeys")}`}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onMouseLeave={() => setActive(null)}
      >
        <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          <ChartGrid ticks={ticks} padLeft={padLeft} width={width} padRight={padRight} />
          {active !== null && (
            <rect x={cx(active) - slot / 2} y={padTop} width={slot} height={innerH} fill="var(--dash-line-subtle)" />
          )}
          {points.map((p, i) => {
            const top = stacked ? (p.top ?? 0) : 0;
            const base = p.value - top;
            const x = cx(i) - barW / 2;
            // A 2px gap keeps the two segments apart without a border.
            const gap = base > 0 && top > 0 ? 2 : 0;
            return (
              <g key={p.date} className="dash-column" style={{ animationDelay: `${Math.min(i * 16, 480)}ms` }}>
                {base > 0 && (
                  <path
                    d={roundedTop(x, y(base), barW, Math.max(1, y(0) - y(base)), top > 0 ? 0 : 3)}
                    fill={stacked || i === best ? "var(--dash-blue)" : "var(--dash-chart-bar)"}
                  />
                )}
                {top > 0 && (
                  <path
                    d={roundedTop(x, y(p.value), barW, Math.max(1.5, y(base) - y(p.value) - gap), 3)}
                    fill="var(--ptec-accent)"
                  />
                )}
              </g>
            );
          })}
          {points.map((p, i) =>
            // Counted back from the newest bucket, so the last day is always named.
            (points.length - 1 - i) % labelEvery === 0 ? (
              <text
                key={p.date}
                x={i === points.length - 1 ? Math.min(cx(i) + 20, width) : cx(i)}
                y={height - 8}
                textAnchor={i === points.length - 1 ? "end" : "middle"}
                {...AXIS_TEXT}
              >
                {bucket(p.date)}
              </text>
            ) : null,
          )}
          {/* A whole column per bucket, so a one-pixel bar is as easy to
              reach as a tall one. */}
          {points.map((p, i) => (
            <rect
              key={`hit-${p.date}`}
              x={cx(i) - slot / 2}
              y={padTop}
              width={slot}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
              onClick={() => setActive(i)}
            />
          ))}
        </svg>

        {read && active !== null && (
          <div
            className="dash-tip"
            style={{
              left: readoutX,
              top: Math.max(96, y(read.value) - 6),
              transform: `translate(${shift}, -100%)`,
            }}
          >
            <b>{bucket(read.date)}</b>
            {rowsOf(read).map((row) => (
              <p key={row.name} className="dash-tip-row">
                <span className="dash-key">
                  <i style={{ background: row.color }} />
                  {row.name}
                </span>
                <span>{nf.format(row.value)}</span>
              </p>
            ))}
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {read && `${bucket(read.date)}: ${rowsOf(read).map((row) => `${row.name} ${nf.format(row.value)}`).join(", ")}`}
        </p>
      </div>

      {summary && <p className="dash-note mt-1">{summary}</p>}
      <details className="mt-2">
        <summary className="dash-link w-fit">{t("showTable")}</summary>
        <div className="dash-scroll mt-2 max-h-72 overflow-y-auto" tabIndex={0}>
          <table className="dash-table">
            <caption className="sr-only">{summary ?? label}</caption>
            <thead className="sticky top-0 bg-bg-surface">
              <tr>
                <th scope="col">{t("date")}</th>
                <th scope="col">{label}</th>
                {stacked && <th scope="col">{topLabel}</th>}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.date}>
                  <th scope="row">{bucket(p.date)}</th>
                  <td>{nf.format(p.value)}</td>
                  {stacked && <td>{nf.format(p.top ?? 0)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
