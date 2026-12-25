"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { monotoneAreaPath, monotoneSegments, niceChartMaximum, segmentsPath } from "@/components/admin/dashboard/analytics/chart-math";

/** The drawing is stretched to the width of the page by the browser, so the
 *  server can draw it without knowing that width. */
const W = 1000;
const H = 300;

export type PlotSeries = {
  id: string;
  /** A css colour: var(--cm-views). */
  color: string;
  values: number[];
  /** A soft fill below the line. */
  fill?: boolean;
};

export type PlotTick = { index: number; label: string; /** Left out where the graph is narrow. */ extra: boolean };

/** niceChartMaximum has no step of 25, so 100 would sit halfway up. */
function scaleTop(values: number[]): number {
  const top = niceChartMaximum(Math.max(0, ...values));
  return top >= 200 && Math.max(...values) <= top / 2 ? top / 2 : top;
}

const at = (share: number) => `${share * 100}%`;

/**
 * Lines over a hairline grid, read by mouse, touch or arrow keys.
 *
 * It is a slider for assistive technology: the one role whose arrow keys reach
 * the page, and whose value ("18 Dec to 24 Dec: Views 12") is read out on every
 * step. The parent holds the point being read, so that a zoom can keep it.
 */
export default function MetricPlot({
  series, positions, maximum, formatValue, ticks, active, onActive, card, label, hint, valueText,
  dashedEnd = false, small = false, view, still = false, onSelect, onKey,
}: {
  series: PlotSeries[];
  /** Where each point sits, 0 to 1. */
  positions: number[];
  /** Top of the scale. Left out, it follows the values. */
  maximum?: number;
  formatValue: (value: number) => string;
  ticks: PlotTick[];
  active: number | null;
  onActive: (index: number | null) => void;
  card: (index: number) => ReactNode;
  label: string;
  hint: string;
  valueText: (index: number) => string;
  /** The last point can still grow: the line to it is broken. */
  dashedEnd?: boolean;
  small?: boolean;
  /** The part of time in view. When it changes, the lines glide from the old one. */
  view?: { start: number; end: number };
  still?: boolean;
  /** Dragging across the graph with a mouse picks these two points. */
  onSelect?: (first: number, last: number) => void;
  /** Keys the graph does not use itself. True when handled. */
  onKey?: (event: KeyboardEvent) => boolean;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const lines = useRef<SVGGElement>(null);
  const seen = useRef(view);
  const pressed = useRef<number | null>(null);
  const [band, setBand] = useState<{ from: number; to: number } | null>(null);

  const count = positions.length;
  const top = maximum ?? scaleTop(series.flatMap((item) => item.values));
  const height = (value: number) => 1 - value / top;
  const shown = active !== null && active < count ? active : null;

  // Zoom, move and period changes: the new lines start where they were in the old view.
  const start = view?.start;
  const end = view?.end;
  useLayoutEffect(() => {
    const old = seen.current;
    if (start === undefined || end === undefined) return;
    seen.current = { start, end };
    if (still || !old || (old.start === start && old.end === end)) return;
    if (!lines.current?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const span = old.end - old.start;
    const scale = Math.min(6, Math.max(0.15, (end - start) / span));
    const shift = Math.min(W, Math.max(-W * scale, ((start - old.start) / span) * W));
    const run = lines.current.animate(
      [{ transform: `translateX(${shift}px) scaleX(${scale})`, opacity: 0.35 }, { transform: "none", opacity: 1 }],
      { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
    return () => run.cancel();
  }, [start, end, still]);

  // A finger leaves no hover behind, so a tap elsewhere closes the card.
  useEffect(() => {
    if (shown === null) return;
    const close = (event: globalThis.PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) onActive(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [shown, onActive]);

  const shareOf = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return rect.width ? Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) : 0;
  };
  const nearest = (share: number) =>
    positions.reduce((best, x, index) => (Math.abs(x - share) < Math.abs(positions[best] - share) ? index : best), 0);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    onActive(nearest(shareOf(event)));
    if (onSelect && event.pointerType === "mouse" && event.button === 0) {
      pressed.current = shareOf(event);
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const share = shareOf(event);
    onActive(nearest(share));
    if (pressed.current === null) return;
    const wide = Math.abs(share - pressed.current) * event.currentTarget.clientWidth > 8;
    setBand(wide ? { from: Math.min(share, pressed.current), to: Math.max(share, pressed.current) } : null);
  };
  const dropBand = () => {
    pressed.current = null;
    setBand(null);
  };
  const up = () => {
    if (band && onSelect) onSelect(nearest(band.from), nearest(band.to));
    dropBand();
  };

  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      if (shown === null && !band) return;
      dropBand();
      onActive(null);
    } else if (onKey?.(event)) {
      // The parent has moved or zoomed the view.
    } else if (event.ctrlKey || event.metaKey || event.altKey) return;
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") onActive(shown === null ? 0 : Math.min(count - 1, shown + 1));
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") onActive(shown === null ? count - 1 : Math.max(0, shown - 1));
    else if (event.key === "Home") onActive(0);
    else if (event.key === "End") onActive(count - 1);
    else return;
    event.preventDefault();
  };

  // The card moves to the foot of a narrow graph when the point is near the top.
  const peak = shown === null ? 1 : Math.min(...series.map((item) => height(item.values[shown])));
  const x = shown === null ? 0 : positions[shown];

  return (
    <div className="cmc-plot" data-small={small || undefined}>
      {[0, 1, 2, 3, 4].map((line) => (
        <div key={line} className="cmc-grid" data-zero={line === 0 || undefined} style={{ "--y": 1 - line / 4 } as CSSProperties} aria-hidden="true">
          <span>{formatValue((top * line) / 4)}</span>
        </div>
      ))}
      <div
        ref={box}
        className="cmc-area"
        data-zoom={onSelect ? "" : undefined}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-describedby={`${id}-hint`}
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={(shown ?? count - 1) + 1}
        aria-valuetext={valueText(shown ?? count - 1)}
        onKeyDown={key}
        onBlur={() => { dropBand(); onActive(null); }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { dropBand(); onActive(null); }}
        onPointerLeave={(event) => { if (event.pointerType === "mouse" && pressed.current === null) onActive(null); }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--cm-views)" stopOpacity=".14" />
              <stop offset="1" stopColor="var(--cm-views)" stopOpacity="0" />
            </linearGradient>
            {/* Room above and below for the width of a line. */}
            <clipPath id={`${id}-clip`}><rect x="-6" y="-8" width={W + 12} height={H + 16} /></clipPath>
          </defs>
          <g clipPath={`url(#${id}-clip)`}>
            <g ref={lines}>
              {series.map((item) => {
                const points = item.values.map((value, index) => ({ x: positions[index] * W, y: height(value) * H }));
                const segments = monotoneSegments(points);
                const solid = dashedEnd ? segments.slice(0, -1) : segments;
                const last = dashedEnd ? segments.at(-1) : undefined;
                return (
                  <g key={item.id} className="cmc-line" style={{ color: item.color }}>
                    {item.fill && count > 1 && <path d={monotoneAreaPath(points, H)} fill={`url(#${id}-fill)`} />}
                    {solid.length > 0 && <path d={segmentsPath(solid, points[0])} />}
                    {last && <path d={segmentsPath([last], last.start)} data-dashed="" />}
                  </g>
                );
              })}
            </g>
          </g>
        </svg>
        {/* A single point has no line to show it. */}
        {count === 1 && shown === null && series.map((item) => (
          <i key={item.id} className="cmc-dot" style={{ left: at(positions[0]), top: at(height(item.values[0])), background: item.color }} />
        ))}
        {band && <div className="cmc-band" style={{ left: at(band.from), width: at(band.to - band.from) }} />}
        {shown !== null && (
          <>
            <div className="cmc-cross" style={{ left: at(x) }} />
            {series.map((item) => (
              <i key={item.id} className="cmc-dot" style={{ left: at(x), top: at(height(item.values[shown])), background: item.color }} />
            ))}
            {!band && (
              <div className="cmc-card" data-side={x > 0.5 ? "before" : "after"} data-low={peak < 0.5 || undefined} style={{ left: at(x), "--x": x } as CSSProperties}>
                {card(shown)}
              </div>
            )}
          </>
        )}
      </div>
      <p id={`${id}-hint`} className="cmc-sr">{hint}</p>
      <div className="cmc-xs" aria-hidden="true">
        {ticks.map((tick) => {
          const place = positions[tick.index];
          return (
            <span key={tick.index} data-extra={tick.extra || undefined} style={{ left: at(place), transform: `translateX(${-100 * place}%)` }}>
              {tick.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
