"use client";

import { useState, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useContainerWidth, formatBucket, AXIS_TEXT, ChartGrid } from "./chart-utils";
import { numberFormat } from "./formatters";

/** A four-step axis on round numbers (1, 2, 2.5 or 5 × a power of ten), so
 *  the gridlines read 25 / 50 / 75 / 100 rather than 22 / 44 / 66 / 88. */
function niceStep(max: number): number {
  const raw = Math.max(1, max) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10;
  return Math.max(1, unit * pow);
}

/** A bar segment with only its TOP corners rounded — the cap of a stack. */
function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

type Point = { date: string; searches: number; zeroResults: number };

/**
 * Search activity: one stacked bar per bucket — searches that found something
 * at the base, searches that found NOTHING stacked on top in the danger
 * colour — so the volume and the failure share read off the same mark.
 *
 * It was two lines on one axis: the zero-result line sat under the searches
 * line at a fraction of its height and, on a quiet period, the two collapsed
 * onto the baseline as one red-and-blue rule that said nothing at all.
 *
 * Hover or arrow keys select a bucket and show its numbers; the summary line
 * states the period's total, its no-result share and its busiest bucket; and
 * the data table stays available for anyone who wants the rows.
 */
export default function SearchTrendChart({
  trend,
  granularity,
}: {
  trend: Point[];
  granularity: "hour" | "day";
}) {
  const t = useTranslations("adminDashboard.searchAi");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const [ref, width] = useContainerWidth();
  const [active, setActive] = useState<number | null>(null);

  const total = trend.reduce((s, p) => s + p.searches, 0);
  const zeroTotal = trend.reduce((s, p) => s + p.zeroResults, 0);
  const srSummary = t("trendSr", { total, zero: zeroTotal });
  const peakIndex = trend.reduce((best, p, i) => (p.searches > trend[best].searches ? i : best), 0);

  const height = 220;
  const padLeft = 34;
  const padRight = 8;
  const padTop = 10;
  const padBottom = 24;
  const innerW = Math.max(50, width - padLeft - padRight);
  const innerH = height - padTop - padBottom;

  const step = niceStep(Math.max(...trend.map((p) => p.searches)));
  const maxVal = step * 4;
  const y = (v: number) => padTop + innerH - (v / maxVal) * innerH;
  const slot = innerW / Math.max(1, trend.length);
  const barW = Math.max(2, Math.min(28, slot * 0.64));
  const cx = (i: number) => padLeft + slot * (i + 0.5);

  const ticks = [0, 1, 2, 3, 4].map((k) => ({ v: k * step, y: y(k * step) }));
  const labelEvery = Math.max(1, Math.ceil(trend.length / Math.max(3, Math.floor(innerW / 64))));

  const tip = (p: Point) =>
    t("trendTip", { date: formatBucket(p.date, granularity), searches: nf.format(p.searches), zero: nf.format(p.zeroResults) });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const last = trend.length - 1;
    setActive((cur) => {
      if (e.key === "Home") return 0;
      if (e.key === "End") return last;
      const from = cur ?? last;
      return Math.min(last, Math.max(0, from + (e.key === "ArrowRight" ? 1 : -1)));
    });
  };

  if (total === 0) {
    return (
      <p className="flex min-h-[200px] items-center justify-center px-4 text-center text-[13px] text-text-muted">
        {t("trendEmpty")}
      </p>
    );
  }

  const activePoint = active === null ? null : trend[active];
  // Keep the tooltip inside the plot: flip it to the left of the bar past
  // the middle, so the last days never open a box off the card's edge.
  const tipLeft = active === null ? 0 : cx(active);
  const tipFlip = active !== null && tipLeft > width / 2;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="dash-metaline flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
          <span className="dash-metaitem font-semibold text-text-heading">{t("trendTotal", { count: nf.format(total) })}</span>
          <span className="dash-metaitem">{t("trendZeroShare", { pct: Math.round((zeroTotal / total) * 100) })}</span>
          <span className="dash-metaitem">
            {t("trendPeak", {
              date: formatBucket(trend[peakIndex].date, granularity),
              count: nf.format(trend[peakIndex].searches),
            })}
          </span>
        </p>
        <div className="flex items-center gap-4 text-xs text-text-body" aria-hidden="true">
          <span className="flex items-center gap-1.5">
            <span className="dash-strend-key" style={{ background: "var(--ptec-series-views)" }} />
            {t("trendFound")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="dash-strend-key" style={{ background: "var(--ptec-danger)" }} />
            {t("trendNoResults")}
          </span>
        </div>
      </div>

      {/* Focusable so the arrow keys can walk the bars; the live region reads
          the selected bucket out. */}
      <div
        ref={ref}
        className="dash-strend relative mt-3 rounded-[var(--dash-r-sm)]"
        tabIndex={0}
        aria-label={`${srSummary} ${t("trendKeys")}`}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onMouseLeave={() => setActive(null)}
      >
        <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          <ChartGrid ticks={ticks} padLeft={padLeft} width={width} padRight={padRight} />
          {active !== null && (
            <rect
              x={cx(active) - slot / 2}
              y={padTop}
              width={slot}
              height={innerH}
              fill="var(--dash-line-subtle)"
            />
          )}
          {trend.map((p, i) => {
            const found = p.searches - p.zeroResults;
            const dim = active !== null && active !== i;
            return (
              <g
                key={p.date}
                className="dash-strend-bar"
                style={{ animationDelay: `${Math.min(i * 16, 480)}ms`, opacity: dim ? 0.45 : 1 }}
              >
                {/* The base segment is square; whichever segment ends the
                    stack takes the rounded cap, so the two meet flush. */}
                {found > 0 &&
                  (p.zeroResults > 0 ? (
                    <rect
                      x={cx(i) - barW / 2}
                      y={y(found)}
                      width={barW}
                      height={Math.max(0, y(0) - y(found))}
                      fill="var(--ptec-series-views)"
                    />
                  ) : (
                    <path
                      d={roundedTop(cx(i) - barW / 2, y(found), barW, Math.max(0, y(0) - y(found)), 3)}
                      fill="var(--ptec-series-views)"
                    />
                  ))}
                {p.zeroResults > 0 && (
                  <path
                    d={roundedTop(cx(i) - barW / 2, y(p.searches), barW, Math.max(1.5, y(found) - y(p.searches)), 3)}
                    fill="var(--ptec-danger)"
                  />
                )}
              </g>
            );
          })}
          {trend.map((p, i) =>
            i % labelEvery === 0 ? (
              <text key={p.date} x={cx(i)} y={height - 6} textAnchor="middle" {...AXIS_TEXT}>
                {formatBucket(p.date, granularity)}
              </text>
            ) : null,
          )}
          {/* Hit areas: a whole column per bucket, so a one-pixel bar is as
              easy to hover as a tall one. */}
          {trend.map((p, i) => (
            <rect
              key={`hit-${p.date}`}
              x={cx(i) - slot / 2}
              y={padTop}
              width={slot}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
            />
          ))}
        </svg>

        {activePoint && (
          <div
            className="dash-strend-tip"
            style={{
              left: tipLeft,
              top: Math.max(padTop, y(activePoint.searches) - 8),
              transform: tipFlip ? "translate(calc(-100% - 12px), -100%)" : "translate(12px, -100%)",
            }}
          >
            <p className="font-semibold text-text-heading">{formatBucket(activePoint.date, granularity)}</p>
            <p className="mt-1 flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5">
                <span className="dash-strend-key" style={{ background: "var(--ptec-series-views)" }} />
                {t("trendFound")}
              </span>
              <span className="font-semibold tabular-nums text-text-heading">
                {nf.format(activePoint.searches - activePoint.zeroResults)}
              </span>
            </p>
            <p className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5">
                <span className="dash-strend-key" style={{ background: "var(--ptec-danger)" }} />
                {t("trendNoResults")}
              </span>
              <span className="font-semibold tabular-nums text-text-heading">{nf.format(activePoint.zeroResults)}</span>
            </p>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {activePoint ? tip(activePoint) : ""}
        </p>
      </div>

      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-semibold text-text-muted hover:text-brand">
          {t("showTable")}
        </summary>
        <div className="mt-2 max-h-48 overflow-auto rounded-[var(--dash-r-md)] border border-[var(--dash-line)]">
          <table className="w-full text-xs">
            <caption className="sr-only">{srSummary}</caption>
            <thead className="sticky top-0 bg-[var(--dash-well)]">
              <tr>
                <th scope="col" className="px-3 py-1.5 text-start font-semibold text-text-muted">{t("date")}</th>
                <th scope="col" className="px-3 py-1.5 text-end font-semibold text-text-muted">{t("trendSearches")}</th>
                <th scope="col" className="px-3 py-1.5 text-end font-semibold text-text-muted">{t("trendNoResults")}</th>
              </tr>
            </thead>
            <tbody>
              {trend.map((p) => (
                <tr key={p.date} className="border-t border-[var(--dash-line-subtle)]">
                  <th scope="row" className="px-3 py-1 text-start font-medium text-text-body">
                    {formatBucket(p.date, granularity)}
                  </th>
                  <td className="px-3 py-1 text-end tabular-nums">{nf.format(p.searches)}</td>
                  <td className="px-3 py-1 text-end tabular-nums">{nf.format(p.zeroResults)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
