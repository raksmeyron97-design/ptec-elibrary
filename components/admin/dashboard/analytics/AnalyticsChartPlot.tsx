"use client";

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { DashboardMetric } from "@/lib/admin/dashboard-shared";
import { ANALYTICS_LIMITS } from "@/lib/admin/engagement-breakdown";
import {
  createChartGeometry,
  monotoneAreaPath,
  monotoneSegments,
  segmentsPath,
  visiblePointIndexes,
  type ChartCoordinate,
} from "./chart-math";
import SeriesKey from "./SeriesKey";
import {
  ANALYTICS_CHART_TOKENS,
  METRIC_CHART_STYLE,
  type ChartMarkerShape,
} from "./chart-tokens";

export type AnalyticsPlotPoint = { date: string; value: number };
export type AnalyticsPlotSeries = {
  id: string;
  metric: DashboardMetric;
  label: string;
  points: AnalyticsPlotPoint[];
  comparison?: boolean;
};
export type AnalyticsPlotAnnotation = { date: string; label: string };

type ActivePoint = { seriesId: string; pointIndex: number };
type ReadoutRow = { id: string; label: string; value: number; metric: DashboardMetric; comparison: boolean };

const RING = ANALYTICS_CHART_TOKENS.markerRing;
const RING_W = ANALYTICS_CHART_TOKENS.markerRingWidth;

/**
 * A data marker: the shape carries the series (so identity survives without
 * colour) and the ring is the page colour, which is what keeps two markers
 * legible where they overlap — a coloured stroke there would be ink that is
 * not data.
 */
function Marker({
  shape,
  x,
  y,
  color,
  emphasis = false,
}: {
  shape: ChartMarkerShape;
  x: number;
  y: number;
  color: string;
  emphasis?: boolean;
}) {
  const scale = emphasis ? 1.25 : 1;
  const common = { fill: color, stroke: RING, strokeWidth: RING_W, paintOrder: "stroke" as const };
  if (shape === "square") {
    const s = 3.2 * scale;
    return <rect x={x - s} y={y - s} width={s * 2} height={s * 2} rx="1" {...common} />;
  }
  if (shape === "diamond") {
    const s = 4.4 * scale;
    return <path d={`M${x},${y - s} L${x + s},${y} L${x},${y + s} L${x - s},${y} Z`} {...common} />;
  }
  if (shape === "triangle") {
    const s = 4.4 * scale;
    return <path d={`M${x},${y - s} L${x + s},${y + s * 0.78} L${x - s},${y + s * 0.78} Z`} {...common} />;
  }
  return <circle cx={x} cy={y} r={ANALYTICS_CHART_TOKENS.markerRadius * scale} {...common} />;
}

/**
 * The engagement plot.
 *
 * Reading a value is a *crosshair* interaction, not a "land on the dot"
 * interaction: the pointer only has to be at the right X, an overlay finds the
 * nearest bucket, and one readout names every series there. Aiming at a 4px
 * marker was the previous contract, and it is the classic way a chart ends up
 * technically interactive and practically unusable.
 *
 * Markers are therefore drawn only where they carry meaning — the bucket being
 * read, the selected bucket, the best one — instead of a comb
 * of dots across every sampled position. The invisible per-point hit targets
 * stay, because they are what makes the plot keyboard-navigable (arrow keys,
 * Home/End, Enter to drill in), and keyboard focus produces exactly the same
 * readout as hover.
 */
export function AnalyticsChartPlot({
  width,
  height,
  series,
  annotations = [],
  selectedBucket,
  partialBucket = null,
  changeLabel,
  label,
  description,
  formatBucket,
  formatValue = (value) => String(value),
  pointLabel,
  onSelectPoint,
}: {
  width: number;
  height: number;
  series: AnalyticsPlotSeries[];
  annotations?: AnalyticsPlotAnnotation[];
  selectedBucket: string | null;
  /** The bucket still being counted (today): the line into it is dotted. */
  partialBucket?: string | null;
  /** Names the change against the previous period in the readout. */
  changeLabel?: string;
  label: string;
  description: string;
  formatBucket: (bucket: string) => string;
  formatValue?: (value: number) => string;
  pointLabel: (input: { date: string; value: number; series: string }) => string;
  onSelectPoint?: (input: { bucket: string; metric: DashboardMetric }) => void;
}) {
  const id = useId();
  const [activePoint, setActivePoint] = useState<ActivePoint | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const pointRefs = useRef(new Map<string, SVGGElement>());
  const buckets = Array.from(new Set(series.flatMap((item) => item.points.map((point) => point.date)))).sort();
  const bucketIndex = new Map(buckets.map((bucket, index) => [bucket, index]));
  const maximum = Math.max(0, ...series.flatMap((item) => item.points.map((point) => point.value)));
  const geometry = createChartGeometry({ width, height, maximum, top: 30, right: 24, left: 46 });
  const plotBottom = height - geometry.bottom;
  const metricSeries = series.filter((item) => !item.comparison);
  /** A lone line has nothing to be distinguished from, so it is never dashed. */
  const multiSeries = metricSeries.length > 1;
  const coordinates = (item: AnalyticsPlotSeries): ChartCoordinate[] =>
    item.points
      .map((point) => ({
        x: geometry.x(bucketIndex.get(point.date) ?? 0, buckets.length),
        y: geometry.y(point.value),
      }))
      .sort((a, b) => a.x - b.x);
  const selectedIndex = selectedBucket ? bucketIndex.get(selectedBucket) : undefined;
  const labelEvery = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(geometry.innerWidth / 92))));
  const interactiveIndexes = new Map(
    metricSeries.map((item) => [item.id, visiblePointIndexes(item.points.length, ANALYTICS_LIMITS.maxVisibleChartPoints)]),
  );
  const annotationByBucket = new Map(annotations.map((annotation) => [annotation.date, annotation]));

  // ── What the readout is currently describing ───────────────────────────
  // Pointer hover wins, then keyboard focus, then the pinned selection — one
  // index, so hover and focus can never show two different things.
  const focusIndex = activePoint
    ? bucketIndex.get(series.find((item) => item.id === activePoint.seriesId)?.points[activePoint.pointIndex]?.date ?? "")
    : undefined;
  const readoutIndex = hoverIndex ?? focusIndex ?? selectedIndex ?? null;
  const readoutBucket = readoutIndex === null ? null : buckets[readoutIndex] ?? null;
  const readoutRows: ReadoutRow[] = readoutBucket
    ? series.flatMap((item) => {
        const point = item.points.find((candidate) => candidate.date === readoutBucket);
        return point
          ? [{
              id: item.id,
              label: item.label,
              value: point.value,
              metric: item.metric,
              comparison: Boolean(item.comparison),
            }]
          : [];
      })
    : [];
  const readoutX = readoutIndex === null ? 0 : geometry.x(readoutIndex, buckets.length);
  const readoutTopY = readoutRows.length > 0
    ? Math.min(...readoutRows.map((row) => geometry.y(row.value)))
    : geometry.top;
  // While nothing is read, a lone measure names its best bucket.
  const lone = multiSeries ? undefined : metricSeries[0];
  const peak = lone?.points.reduce<AnalyticsPlotPoint | null>(
    (best, point) => (point.value > (best?.value ?? 0) ? point : best),
    null,
  );
  const showPeak = Boolean(peak) && readoutIndex === null;
  const compared = readoutRows.length === 2 && readoutRows[1].comparison && readoutRows[1].value > 0;
  const change = compared ? Math.round((readoutRows[0].value / readoutRows[1].value - 1) * 100) : null;
  const tooltipId = `${id}-tooltip`;
  // Flip the readout at the edges instead of clamping it inward — a clamped
  // tooltip detaches from the crosshair it belongs to.
  const edge = Math.min(160, geometry.innerWidth / 2);
  const anchor = readoutX < geometry.left + edge ? "start" : readoutX > width - geometry.right - edge ? "end" : "center";
  // On a phone the readout is wider than either edge allows, so it slides
  // across with the pointer instead: at the left edge it opens to the right,
  // at the right edge to the left, and it never leaves the page.
  const anchorTransform = width < 560 ? `${(-100 * readoutX) / width}%` : anchor === "center" ? "-50%" : anchor === "start" ? "-8px" : "calc(-100% + 8px)";
  const below = readoutTopY < 108;

  /** Pointer position → nearest bucket, in viewBox units (the SVG is scaled). */
  const readPointer = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0 || box.height === 0 || buckets.length === 0) return null;
    const local = ((event.clientX - box.left) / box.width) * geometry.innerWidth;
    const step = buckets.length > 1 ? geometry.innerWidth / (buckets.length - 1) : geometry.innerWidth;
    const index = Math.min(buckets.length - 1, Math.max(0, Math.round(local / step)));
    const pointerY = ((event.clientY - box.top) / box.height) * (plotBottom - geometry.top) + geometry.top;
    return { index, pointerY };
  };

  /** Clicking the plot drills into the series whose point is nearest the pointer. */
  const selectNearest = (event: PointerEvent<SVGRectElement>) => {
    const hit = readPointer(event);
    if (!hit || !onSelectPoint) return;
    const bucket = buckets[hit.index];
    const candidates = metricSeries
      .map((item) => {
        const point = item.points.find((candidate) => candidate.date === bucket);
        return point ? { metric: item.metric, distance: Math.abs(geometry.y(point.value) - hit.pointerY) } : null;
      })
      .filter((candidate): candidate is { metric: DashboardMetric; distance: number } => candidate !== null)
      .sort((a, b) => a.distance - b.distance);
    if (candidates.length > 0) onSelectPoint({ bucket, metric: candidates[0].metric });
  };

  const activate = (
    event: KeyboardEvent<SVGGElement>,
    item: AnalyticsPlotSeries,
    pointIndex: number,
  ) => {
    const point = item.points[pointIndex];
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectPoint?.({ bucket: point.date, metric: item.metric });
      return;
    }
    if (event.key === "Escape") {
      setActivePoint(null);
      return;
    }
    const indexes = interactiveIndexes.get(item.id) ?? [];
    const position = indexes.indexOf(pointIndex);
    let targetPosition: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") targetPosition = Math.min(indexes.length - 1, position + 1);
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") targetPosition = Math.max(0, position - 1);
    if (event.key === "Home") targetPosition = 0;
    if (event.key === "End") targetPosition = indexes.length - 1;
    if (targetPosition === null) return;
    event.preventDefault();
    const targetIndex = indexes[targetPosition];
    pointRefs.current.get(`${item.id}:${targetIndex}`)?.focus();
    setActivePoint({ seriesId: item.id, pointIndex: targetIndex });
  };

  return (
    <div className="relative" onPointerLeave={() => { setHoverIndex(null); setActivePoint(null); }}>
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        data-testid="analytics-chart-plot"
      >
        <title id={`${id}-title`}>{label}</title>
        <desc id={`${id}-description`}>{description}</desc>
        <defs>
          {metricSeries.map((item) => (
            <linearGradient key={item.id} id={`${id}-${item.id}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={METRIC_CHART_STYLE[item.metric].stroke}
                stopOpacity={ANALYTICS_CHART_TOKENS.areaOpacity}
              />
              <stop offset="100%" stopColor={METRIC_CHART_STYLE[item.metric].stroke} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>

        {/* Ruler: solid hairlines, the zero line one step stronger. */}
        {geometry.ticks.map((tick, index) => (
          <g key={tick.value} aria-hidden="true">
            <line
              x1={geometry.left}
              x2={width - geometry.right}
              y1={tick.y}
              y2={tick.y}
              stroke={index === 0 ? ANALYTICS_CHART_TOKENS.baseline : ANALYTICS_CHART_TOKENS.grid}
              strokeWidth="1"
            />
            <text
              x={geometry.left - 8}
              y={tick.y}
              textAnchor="end"
              dominantBaseline="middle"
              fill={ANALYTICS_CHART_TOKENS.axis}
              fontSize="13"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {formatValue(tick.value)}
            </text>
          </g>
        ))}

        {/* Publish markers: a quiet gold rule plus a cap on the top edge. The
            count itself is carried in the readout, so this only has to say
            "something shipped here", not shout it. */}
        {annotations.map((annotation) => {
          const index = bucketIndex.get(annotation.date);
          if (index === undefined) return null;
          const x = geometry.x(index, buckets.length);
          return (
            <g key={`${annotation.date}-${annotation.label}`} aria-label={annotation.label}>
              <line
                x1={x}
                x2={x}
                y1={geometry.top}
                y2={plotBottom}
                stroke={ANALYTICS_CHART_TOKENS.annotation}
                strokeWidth="1"
                strokeOpacity="0.4"
              />
              <path
                d={`M${x},${geometry.top - 5} L${x + 4},${geometry.top} L${x},${geometry.top + 5} L${x - 4},${geometry.top} Z`}
                fill={ANALYTICS_CHART_TOKENS.annotation}
              >
                <title>{annotation.label}</title>
              </path>
            </g>
          );
        })}

        {/* Pinned selection stays dashed — it is a bookmark, not a reading. */}
        {selectedIndex !== undefined && (
          <line
            x1={geometry.x(selectedIndex, buckets.length)}
            x2={geometry.x(selectedIndex, buckets.length)}
            y1={geometry.top}
            y2={plotBottom}
            stroke={ANALYTICS_CHART_TOKENS.selection}
            strokeWidth="1.5"
            strokeDasharray="3 3"
            aria-hidden="true"
          />
        )}

        {/* Crosshair for the bucket being read. */}
        {readoutIndex !== null && (
          <line
            x1={readoutX}
            x2={readoutX}
            y1={geometry.top}
            y2={plotBottom}
            stroke={ANALYTICS_CHART_TOKENS.crosshair}
            strokeWidth="1"
            aria-hidden="true"
            data-testid="analytics-chart-crosshair"
          />
        )}

        {/* Keyed by what is drawn, so choosing another measure or grain sweeps
            the lines in again and a hover does not. */}
        <g key={`${series.map((item) => item.id).join()}:${buckets.length}`} className="dash-draw">
          {series.map((item, seriesIndex) => {
            const points = coordinates(item);
            const style = METRIC_CHART_STYLE[item.metric];
            const mainCurrent = !item.comparison && seriesIndex === 0;
            const stroke = item.comparison ? ANALYTICS_CHART_TOKENS.previous : style.stroke;
            const partial =
              !item.comparison && points.length > 1 && partialBucket !== null && item.points.at(-1)?.date === partialBucket;
            const tail = partial ? monotoneSegments(points).at(-1) : undefined;
            return (
              <g key={item.id} data-series={item.id}>
                {mainCurrent && points.length > 0 && (
                  <path
                    d={monotoneAreaPath(points, geometry.y(0))}
                    fill={`url(#${id}-${item.id}-area)`}
                    pointerEvents="none"
                  />
                )}
                <path
                  d={segmentsPath(partial ? monotoneSegments(points).slice(0, -1) : monotoneSegments(points), points[0])}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={item.comparison
                    ? ANALYTICS_CHART_TOKENS.comparisonLineWidth
                    : ANALYTICS_CHART_TOKENS.lineWidth}
                  strokeDasharray={!item.comparison && multiSeries ? style.dash : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                  data-testid={`series-path-${item.id}`}
                />
                {tail && (
                  <path
                    d={segmentsPath([tail], tail.start)}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={ANALYTICS_CHART_TOKENS.lineWidth}
                    strokeDasharray={ANALYTICS_CHART_TOKENS.partialDash}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                    data-testid={`series-partial-${item.id}`}
                  />
                )}
              </g>
            );
          })}
        </g>

        {lone && peak && showPeak && (
          <g className="dash-land" pointerEvents="none" aria-hidden="true">
            <circle
              cx={geometry.x(bucketIndex.get(peak.date) ?? 0, buckets.length)}
              cy={geometry.y(peak.value)}
              r="4.5"
              fill={ANALYTICS_CHART_TOKENS.surface}
              stroke={METRIC_CHART_STYLE[lone.metric].stroke}
              strokeWidth="2"
            />
            <text
              x={geometry.x(bucketIndex.get(peak.date) ?? 0, buckets.length)}
              y={geometry.y(peak.value) - 13}
              textAnchor="middle"
              fill="var(--dash-ink)"
              fontSize="14"
              fontWeight="700"
            >
              {formatValue(peak.value)}
            </text>
          </g>
        )}

        {/* Marks worth drawing: the pinned bucket and the one under the
            crosshair; with several measures, also where each line ends. */}
        {metricSeries.map((item) => {
          const last = item.points.at(-1);
          const shown = new Map<string, AnalyticsPlotPoint>();
          if (last && multiSeries) shown.set(last.date, last);
          for (const bucket of [selectedBucket, readoutBucket]) {
            if (!bucket) continue;
            const point = item.points.find((candidate) => candidate.date === bucket);
            if (point) shown.set(point.date, point);
          }
          return [...shown.values()].map((point) => (
            <Marker
              key={`${item.id}-mark-${point.date}`}
              shape={METRIC_CHART_STYLE[item.metric].marker}
              x={geometry.x(bucketIndex.get(point.date) ?? 0, buckets.length)}
              y={geometry.y(point.value)}
              color={METRIC_CHART_STYLE[item.metric].stroke}
              emphasis={point.date === readoutBucket || point.date === selectedBucket}
            />
          ));
        })}

        {/* Nearest-X hit layer. The reader aims at a date, never at a mark. */}
        <rect
          x={geometry.left - geometry.innerWidth * 0}
          y={geometry.top}
          width={geometry.innerWidth}
          height={Math.max(1, plotBottom - geometry.top)}
          fill="transparent"
          className="cursor-pointer"
          data-testid="analytics-chart-surface"
          onPointerMove={(event) => setHoverIndex(readPointer(event)?.index ?? null)}
          onPointerDown={(event) => {
            setHoverIndex(readPointer(event)?.index ?? null);
            selectNearest(event);
          }}
          onPointerLeave={() => setHoverIndex(null)}
        />

        {/* Keyboard surface: one focusable target per sampled point, invisible
            and pointer-transparent so it never competes with the hit layer
            above. This is the whole reason arrow-key navigation works. */}
        {metricSeries.map((item) =>
          (interactiveIndexes.get(item.id) ?? []).map((pointIndex) => {
            const point = item.points[pointIndex];
            const x = geometry.x(bucketIndex.get(point.date) ?? 0, buckets.length);
            const y = geometry.y(point.value);
            const ariaLabel = pointLabel({ date: point.date, value: point.value, series: item.label });
            return (
              <g
                key={`${item.id}-${point.date}`}
                ref={(node) => {
                  if (node) pointRefs.current.set(`${item.id}:${pointIndex}`, node);
                  else pointRefs.current.delete(`${item.id}:${pointIndex}`);
                }}
                role="button"
                tabIndex={0}
                aria-label={ariaLabel}
                aria-describedby={readoutBucket === point.date ? tooltipId : undefined}
                aria-pressed={selectedBucket === point.date}
                onClick={() => onSelectPoint?.({ bucket: point.date, metric: item.metric })}
                onKeyDown={(event) => activate(event, item, pointIndex)}
                onFocus={() => setActivePoint({ seriesId: item.id, pointIndex })}
                onBlur={(event) => {
                  if (!event.currentTarget.ownerSVGElement?.contains(event.relatedTarget as Node | null)) {
                    setActivePoint(null);
                  }
                }}
                className="focus:outline-none [&:focus-visible_.analytics-focus]:opacity-100"
                style={{ pointerEvents: "none" }}
              >
                <circle cx={x} cy={y} r="12" fill="transparent" />
                <circle
                  className="analytics-focus opacity-0"
                  cx={x}
                  cy={y}
                  r="8"
                  fill="none"
                  stroke={ANALYTICS_CHART_TOKENS.focus}
                  strokeWidth="2"
                />
              </g>
            );
          }),
        )}

        {buckets.map((bucket, index) =>
          index % labelEvery === 0 || index === buckets.length - 1 ? (
            <text
              key={bucket}
              x={geometry.x(index, buckets.length)}
              y={height - 8}
              textAnchor="middle"
              fill={ANALYTICS_CHART_TOKENS.axis}
              fontSize="13"
              fontWeight={index === readoutIndex ? 700 : 400}
              aria-hidden="true"
            >
              {formatBucket(bucket)}
            </text>
          ) : null,
        )}
      </svg>

      {/* One readout for every series at that X — the reader never has to land
          on a line to get its number. Values lead, names follow: here you
          already know the series and want the figure. */}
      {readoutBucket && readoutRows.length > 0 && (
        <div
          id={tooltipId}
          role="tooltip"
          className="dash-tip"
          style={{
            left: readoutX,
            top: below ? readoutTopY + 16 : Math.max(4, readoutTopY - 14),
            transform: `translate(${anchorTransform}, ${below ? "0" : "-100%"})`,
          }}
        >
          <b>{formatBucket(readoutBucket)}</b>
          <ul>
            {readoutRows.map((row) => (
              <li key={row.id} className="dash-tip-row">
                <span className="dash-key">
                  <SeriesKey metric={row.metric} comparison={row.comparison} dashed={multiSeries} />
                  {row.label}
                </span>
                <span>{formatValue(row.value)}</span>
              </li>
            ))}
          </ul>
          {change !== null && changeLabel && (
            <p className="dash-tip-row">
              <span>{changeLabel}</span>
              <span className={change > 0 ? "dash-up" : change < 0 ? "dash-down" : undefined}>
                {change > 0 ? "+" : change < 0 ? "−" : ""}
                {Math.abs(change)}%
              </span>
            </p>
          )}
          {annotationByBucket.has(readoutBucket) && (
            <p className="max-w-64 whitespace-normal">{annotationByBucket.get(readoutBucket)?.label}</p>
          )}
        </div>
      )}
    </div>
  );
}
