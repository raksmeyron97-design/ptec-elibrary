"use client";

import { useId, useState } from "react";
import { useLocale } from "next-intl";
import { AXIS_TEXT, useContainerWidth } from "@/components/admin/dashboard/chart-utils";
import {
  createChartGeometry,
  monotoneAreaPath,
  monotoneSegments,
  segmentsPath,
} from "@/components/admin/dashboard/analytics/chart-math";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { SectionHead } from "./parts";

export type TimelineSeries = { key: string; name: string; stroke: string; values: number[] };

const Key = ({ stroke }: { stroke: string }) => (
  <svg width="18" height="8" viewBox="0 0 18 8" aria-hidden="true" className="shrink-0">
    <line x1="1" y1="4" x2="17" y2="4" strokeWidth="3" strokeLinecap="round" stroke={stroke} />
  </svg>
);
const MarkKey = ({ stroke }: { stroke: string }) => (
  <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true" className="shrink-0">
    <path d="M9 0l5 5-5 5-5-5z" fill={stroke} />
  </svg>
);

/**
 * A few lines over the same buckets, for Security Console and Security Logs.
 *
 * Read it with the pointer or the arrow keys; one box lists every line there.
 * The same numbers are always in a table too: on request for everyone, and at
 * all times for a screen reader.
 */
export default function TimelineChart({
  title,
  note,
  rest,
  summary,
  labels,
  timeName,
  series,
  marks,
  running = true,
  empty,
  words,
}: {
  title: string;
  note?: string;
  /** A sentence under the legend. */
  rest?: string;
  summary: string;
  /** One per bucket, already in the reader's language. */
  labels: string[];
  timeName: string;
  /** The first one carries the fill. */
  series: TimelineSeries[];
  /** Drawn as a mark on the baseline of a bucket that has any, not as a line. */
  marks?: TimelineSeries;
  /** The last bucket is not over yet: its part of a line is dotted. */
  running?: boolean;
  /** Said instead of the plot when nothing was counted. */
  empty: string;
  words: { show: string; hide: string; legend: string; keys: string };
}) {
  const id = useId();
  const nf = numberFormat(useLocale());
  const [containerRef, width] = useContainerWidth(720);
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const nothing = series.every((line) => sum(line.values) === 0);
  const height = width >= 560 ? 340 : 260;
  const last = labels.length - 1;
  const geometry = createChartGeometry({ width, height, maximum: Math.max(1, ...series.flatMap((line) => line.values)) });
  const plotBottom = height - geometry.bottom;
  const x = (index: number) => geometry.x(index, labels.length);
  const columns = marks ? [...series, marks] : series;
  const labelEvery = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(geometry.innerWidth / 110))));

  const readPointer = (event: React.PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    setActive(Math.min(last, Math.max(0, Math.round(((event.clientX - box.left) / box.width) * last))));
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowLeft: (active ?? last + 1) - 1, ArrowRight: (active ?? -1) + 1, Home: 0, End: last }[event.key];
    if (event.key === "Escape") return setActive(null);
    if (step === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, step)));
  };

  return (
    <section aria-labelledby={`${id}-title`}>
      <SectionHead id={`${id}-title`} title={title} note={note}>
        {!nothing && (
          <button type="button" className="adm-link" aria-pressed={showTable} onClick={() => setShowTable((now) => !now)}>
            {showTable ? words.hide : words.show}
          </button>
        )}
      </SectionHead>
      {nothing ? (
        <p className="ains-none">{empty}</p>
      ) : (
        <>
          <ul className="ains-legend" aria-label={words.legend}>
            {columns.map((line) => (
              <li key={line.key}>
                <span className="ains-key">
                  {line === marks ? <MarkKey stroke={line.stroke} /> : <Key stroke={line.stroke} />}
                  {line.name}
                  <b>{nf.format(sum(line.values))}</b>
                </span>
              </li>
            ))}
          </ul>
          {rest && <p className="ains-sub">{rest}</p>}
          <div className={showTable ? "ains-scroll" : "sr-only"} tabIndex={showTable ? 0 : undefined}>
            <table className="adm-table">
              <caption className="sr-only">{summary}</caption>
              <thead>
                <tr>
                  <th scope="col">{timeName}</th>
                  {columns.map((line) => (
                    <th key={line.key} scope="col" className="ains-num">
                      {line.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {labels.map((label, index) => (
                  <tr key={index}>
                    <th scope="row">{label}</th>
                    {columns.map((line) => (
                      <td key={line.key} className="ains-num">
                        {nf.format(line.values[index])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!showTable && (
            <div
              ref={containerRef}
              className="ains-chart"
              tabIndex={0}
              role="group"
              aria-label={words.keys}
              onKeyDown={onKeyDown}
              onBlur={() => setActive(null)}
              onPointerLeave={() => setActive(null)}
            >
              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}>
                <defs>
                  <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={series[0].stroke} stopOpacity="0.12" />
                    <stop offset="100%" stopColor={series[0].stroke} stopOpacity="0" />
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
                      {nf.format(tick.value)}
                    </text>
                  </g>
                ))}
                {active !== null && (
                  <line x1={x(active)} x2={x(active)} y1={geometry.top} y2={plotBottom} stroke="var(--dash-chart-crosshair)" />
                )}
                {series.map((line, order) => {
                  const at = line.values.map((value, index) => ({ x: x(index), y: geometry.y(value) }));
                  const segments = monotoneSegments(at);
                  const open = running && segments.length > 1 ? segments.slice(-1) : [];
                  const closed = open.length ? segments.slice(0, -1) : segments;
                  const pen = { fill: "none", stroke: line.stroke, strokeWidth: 2.25, strokeLinecap: "round", strokeLinejoin: "round" } as const;
                  const dot = active ?? (at.length === 1 ? 0 : null);
                  return (
                    <g key={line.key}>
                      {order === 0 && at.length > 1 && <path d={monotoneAreaPath(at, geometry.y(0))} fill={`url(#${id}-fill)`} />}
                      <path d={segmentsPath(closed, at[0])} {...pen} />
                      {open.length > 0 && <path d={segmentsPath(open, open[0].start)} {...pen} strokeDasharray="1 5" />}
                      {dot !== null && (
                        <circle cx={at[dot].x} cy={at[dot].y} r="4.5" fill={line.stroke} stroke="var(--dash-surface)" strokeWidth="2" />
                      )}
                    </g>
                  );
                })}
                {marks?.values.map((value, index) =>
                  value > 0 ? (
                    <path key={index} d={`M${x(index)} ${plotBottom - 5}l5 5-5 5-5-5z`} fill={marks.stroke} stroke="var(--dash-surface)" />
                  ) : null,
                )}
                <rect
                  x={geometry.left}
                  y={geometry.top}
                  width={geometry.innerWidth}
                  height={Math.max(1, plotBottom - geometry.top)}
                  fill="transparent"
                  onPointerMove={readPointer}
                  onPointerDown={readPointer}
                />
                {labels.map((label, index) =>
                  // The last date is always there, so the ones close to it give way.
                  index === last || (index % labelEvery === 0 && last - index >= labelEvery * 0.7) ? (
                    <text
                      key={index}
                      x={x(index)}
                      y={height - 6}
                      textAnchor={index === last ? "end" : index === 0 ? "start" : "middle"}
                      {...AXIS_TEXT}
                      aria-hidden="true"
                    >
                      {label}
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
                  <b>{labels[active]}</b>
                  <ul>
                    {columns.map((line) => (
                      <li key={line.key}>
                        {line === marks ? <MarkKey stroke={line.stroke} /> : <Key stroke={line.stroke} />}
                        {line.name}
                        <b>{nf.format(line.values[active])}</b>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="sr-only" aria-live="polite">
                {active !== null &&
                  `${labels[active]}: ${columns.map((line) => `${line.name} ${nf.format(line.values[active])}`).join(", ")}`}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
