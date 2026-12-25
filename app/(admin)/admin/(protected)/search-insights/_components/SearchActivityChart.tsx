"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AXIS_TEXT, useContainerWidth } from "@/components/admin/dashboard/chart-utils";
import {
  createChartGeometry,
  monotoneAreaPath,
  monotonePath,
  monotoneSegments,
  segmentsPath,
} from "@/components/admin/dashboard/analytics/chart-math";
import { dateTimeFormat, middayOf, numberFormat } from "@/components/admin/dashboard/formatters";
import { SectionHead } from "@/components/admin/insights/parts";
import type { SearchTrendPoint } from "@/app/actions/search-insights";
import { ACTIVITY_SERIES, type ActivitySeries } from "@/lib/admin/search-insights-shared";

/**
 * Three series, validated together as a categorical palette (lightness band,
 * chroma floor, protan/deutan ΔE under all pairs, ≥3:1 on white).
 *
 * "No results" wears the danger token on purpose: it is a failure STATE, not
 * an arbitrary third identity, and the legend names it in words either way.
 */
const STROKE: Record<ActivitySeries, string> = {
  searches: "var(--ptec-series-views)",
  noResults: "var(--ptec-danger)",
  clicks: "var(--ptec-series-visitors)",
};
const BEFORE = { stroke: STROKE.searches, strokeWidth: 1.5, opacity: 0.45 } as const;

const Key = (line: React.SVGProps<SVGLineElement>) => (
  <svg width="18" height="8" viewBox="0 0 18 8" aria-hidden="true" className="shrink-0">
    <line x1="1" y1="4" x2="17" y2="4" strokeWidth="3" strokeLinecap="round" {...line} />
  </svg>
);

/**
 * Search activity over the selected window. The range control decides the
 * window and the bucket width; every point is a server-side aggregate.
 *
 * Reading is a crosshair: the pointer only has to be at the right date, or the
 * arrow keys walk through the dates, and one box lists every line there. The
 * same numbers are in the data table, so the box never is the only way.
 */
export default function SearchActivityChart({
  points,
  previous,
  bucketDays,
  running,
}: {
  points: SearchTrendPoint[];
  /** The window before, bucket by bucket. */
  previous: SearchTrendPoint[] | null;
  bucketDays: number;
  /** The last bucket is not over yet: its part of a line is dotted. */
  running: boolean;
}) {
  const t = useTranslations("adminSearchInsights.chart");
  const locale = useLocale();
  const id = useId();
  const [containerRef, width] = useContainerWidth(720);
  const [hidden, setHidden] = useState<Set<ActivitySeries>>(new Set());
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const nf = numberFormat(locale);
  const day = dateTimeFormat(locale, { day: "numeric", month: "short" });
  const formatBucket = (iso: string) => (Number.isNaN(Date.parse(iso)) ? iso : day.format(middayOf(iso)));
  const visible = ACTIVITY_SERIES.filter((series) => !hidden.has(series));
  const before = visible.includes("searches") && previous ? previous.slice(0, points.length) : [];
  const height = width >= 560 ? 384 : 270;

  const geometry = createChartGeometry({
    width,
    height,
    maximum: Math.max(0, ...points.flatMap((point) => visible.map((series) => point[series])), ...before.map((p) => p.searches)),
  });
  const plotBottom = height - geometry.bottom;
  const x = (index: number) => geometry.x(index, points.length);

  const totals = Object.fromEntries(
    ACTIVITY_SERIES.map((series) => [series, points.reduce((sum, point) => sum + point[series], 0)]),
  ) as Record<ActivitySeries, number>;
  const summary = t("summary", {
    searches: nf.format(totals.searches),
    noResults: nf.format(totals.noResults),
    clicks: nf.format(totals.clicks),
    buckets: points.length,
    unit: bucketDays === 1 ? t("unitDay") : bucketDays === 7 ? t("unitWeek") : t("unitMonth"),
  });

  const toggle = (series: ActivitySeries) =>
    setHidden((now) => {
      const next = new Set(now);
      if (next.has(series)) next.delete(series);
      // Never hide the last line: an empty plot is not a state anyone asked for.
      else if (now.size < ACTIVITY_SERIES.length - 1) next.add(series);
      return next;
    });

  const readPointer = (event: React.PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0 || points.length === 0) return;
    const share = (event.clientX - box.left) / box.width;
    setActive(Math.min(points.length - 1, Math.max(0, Math.round(share * (points.length - 1)))));
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const last = points.length - 1;
    const step = { ArrowLeft: (active ?? last + 1) - 1, ArrowRight: (active ?? -1) + 1, Home: 0, End: last }[event.key];
    if (event.key === "Escape") return setActive(null);
    if (step === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, step)));
  };

  const rowsAt = (index: number) => [
    ...visible.map((series) => ({ key: series as string, name: t(`series.${series}`), value: points[index][series], line: { stroke: STROKE[series] } })),
    ...(before[index] ? [{ key: "before", name: t("before"), value: before[index].searches, line: BEFORE }] : []),
  ];
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(geometry.innerWidth / 110))));

  return (
    <section aria-labelledby={`${id}-title`}>
      <SectionHead id={`${id}-title`} title={t("title")}>
        {points.length > 0 && (
          <button type="button" className="adm-link" aria-pressed={showTable} onClick={() => setShowTable((value) => !value)}>
            {showTable ? t("hideTable") : t("showTable")}
          </button>
        )}
      </SectionHead>
      {points.length === 0 ? (
        <p className="ains-none" role="status">
          {t("empty")}
        </p>
      ) : (
        <>
          <ul className="ains-legend" aria-label={t("legend")}>
            {ACTIVITY_SERIES.map((series) => (
              <li key={series}>
                <button type="button" aria-pressed={!hidden.has(series)} onClick={() => toggle(series)}>
                  <Key stroke={STROKE[series]} />
                  {t(`series.${series}`)}
                  <b>{nf.format(totals[series])}</b>
                </button>
              </li>
            ))}
            {before.length > 0 && (
              <li>
                <span className="ains-key">
                  <Key {...BEFORE} />
                  {t("before")}
                </span>
              </li>
            )}
          </ul>
          <p className="sr-only">{summary}</p>

          {showTable ? (
            <div className="ains-scroll" tabIndex={0} role="region" aria-label={t("tableCaption")}>
              <table className="adm-table">
                <caption className="sr-only">{t("tableCaption")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("colDate")}</th>
                    {ACTIVITY_SERIES.map((series) => (
                      <th key={series} scope="col" className="ains-num">
                        {t(`series.${series}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {points.map((point) => (
                    <tr key={point.date}>
                      <th scope="row">{formatBucket(point.date)}</th>
                      {ACTIVITY_SERIES.map((series) => (
                        <td key={series} className="ains-num">
                          {nf.format(point[series])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div
              ref={containerRef}
              className="ains-chart"
              tabIndex={0}
              role="group"
              aria-label={t("chartLabel")}
              onKeyDown={onKeyDown}
              onBlur={() => setActive(null)}
              onPointerLeave={() => setActive(null)}
            >
              <svg
                width="100%"
                height={height}
                viewBox={`0 0 ${width} ${height}`}
                role="img"
                aria-label={summary}
                data-testid="search-activity-chart"
              >
                <defs>
                  <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={STROKE.searches} stopOpacity="0.12" />
                    <stop offset="100%" stopColor={STROKE.searches} stopOpacity="0" />
                  </linearGradient>
                </defs>
                {geometry.ticks.map((tick, index) => (
                  <g key={tick.value} aria-hidden="true">
                    <line
                      x1={geometry.left}
                      x2={width - geometry.right}
                      y1={tick.y}
                      y2={tick.y}
                      stroke={index === 0 ? "var(--dash-chart-baseline)" : "var(--dash-chart-grid)"}
                    />
                    <text x="0" y={tick.y} dominantBaseline="middle" {...AXIS_TEXT}>
                      {nf.format(Math.round(tick.value))}
                    </text>
                  </g>
                ))}
                {active !== null && (
                  <line
                    x1={x(active)}
                    x2={x(active)}
                    y1={geometry.top}
                    y2={plotBottom}
                    stroke="var(--dash-chart-crosshair)"
                    aria-hidden="true"
                    data-testid="search-activity-crosshair"
                  />
                )}
                {before.length > 1 && (
                  <path
                    d={monotonePath(before.map((point, index) => ({ x: x(index), y: geometry.y(point.searches) })))}
                    fill="none"
                    {...BEFORE}
                    strokeLinecap="round"
                  />
                )}
                {visible.map((series) => {
                  const at = points.map((point, index) => ({ x: x(index), y: geometry.y(point[series]) }));
                  const segments = monotoneSegments(at);
                  const open = running && segments.length > 1 ? segments.slice(-1) : [];
                  const closed = open.length ? segments.slice(0, -1) : segments;
                  const line = { fill: "none", stroke: STROKE[series], strokeWidth: 2.25, strokeLinecap: "round", strokeLinejoin: "round" } as const;
                  return (
                    <g key={series}>
                      {series === "searches" && at.length > 1 && (
                        <path d={monotoneAreaPath(at, geometry.y(0))} fill={`url(#${id}-fill)`} />
                      )}
                      <path d={segmentsPath(closed, at[0])} {...line} data-testid={`series-${series}`} />
                      {open.length > 0 && <path d={segmentsPath(open, open[0].start)} {...line} strokeDasharray="1 5" />}
                      {(active !== null || at.length === 1) && (
                        <circle
                          cx={x(active ?? 0)}
                          cy={geometry.y(points[active ?? 0][series])}
                          r="4.5"
                          fill={STROKE[series]}
                          stroke="var(--dash-surface)"
                          strokeWidth="2"
                        />
                      )}
                    </g>
                  );
                })}
                <rect
                  x={geometry.left}
                  y={geometry.top}
                  width={geometry.innerWidth}
                  height={Math.max(1, plotBottom - geometry.top)}
                  fill="transparent"
                  data-testid="search-activity-surface"
                  onPointerMove={readPointer}
                  onPointerDown={readPointer}
                />
                {points.map((point, index) =>
                  // The last date is always there, so the ones close to it give way.
                  index === points.length - 1 || (index % labelEvery === 0 && points.length - 1 - index >= labelEvery * 0.7) ? (
                    <text
                      key={point.date}
                      x={x(index)}
                      y={height - 6}
                      textAnchor={index === points.length - 1 ? "end" : index === 0 ? "start" : "middle"}
                      {...AXIS_TEXT}
                      aria-hidden="true"
                    >
                      {formatBucket(point.date)}
                    </text>
                  ) : null,
                )}
              </svg>
              {active !== null && (
                <div
                  className="ains-tip"
                  aria-hidden="true"
                  style={{
                    top: geometry.top,
                    left: x(active),
                    transform: `translateX(${x(active) > width / 2 ? "calc(-100% - 12px)" : "12px"})`,
                  }}
                >
                  <b>{formatBucket(points[active].date)}</b>
                  <ul>
                    {rowsAt(active).map((row) => (
                      <li key={row.key}>
                        <Key {...row.line} />
                        {row.name}
                        <b>{nf.format(row.value)}</b>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="sr-only" aria-live="polite">
                {active !== null &&
                  `${formatBucket(points[active].date)}: ${rowsAt(active).map((row) => `${row.name} ${nf.format(row.value)}`).join(", ")}`}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
