"use client";

import { useCallback, useMemo, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import {
  MIN_WINDOW, availablePeriods, bucketUnit, buildBuckets, busiestDay, busiestWeekday, daysIn, fitWindow, moveWindow,
  periodRange, sameRange, sumDays, windowShare, zoomWindow, type Bucket, type DayRange, type Period,
} from "@/lib/metrics/series";
import { MEASURES, type ContentMetrics, type Measure } from "@/lib/metrics/types";
import MetricPlot from "./MetricPlot";
import WindowBar from "./WindowBar";
import { axisDay, axisIndexes, fullDay, hourText, rangeEnds, weekdayText } from "./chart-text";

const SERIES = [
  { id: "views", color: "var(--cm-views)" },
  { id: "opens", color: "var(--cm-opens)" },
  { id: "downloads", color: "var(--cm-downloads)" },
] as const;
type SeriesId = (typeof SERIES)[number]["id"];

export default function ViewsChart({ metrics, locale, measures = MEASURES.book }: {
  metrics: Pick<ContentMetrics, "since" | "today" | "days" | "totals" | "busiestHour">;
  locale: string;
  /** The lines that were counted. One line needs no buttons to hide it. */
  measures?: readonly Measure[];
}) {
  const t = useTranslations("contentMetrics.chart");
  const nf = numberFormat(locale);
  const { since, today, days, busiestHour } = metrics;

  const [period, setPeriod] = useState<Period>("all");
  const [zoomed, setZoomed] = useState<DayRange | null>(null);
  const [dragging, setDragging] = useState(false);
  const [off, setOff] = useState<SeriesId[]>([]);
  const [table, setTable] = useState(false);
  /** The day being read. A day and not a point, so that a zoom can keep it. */
  const [reading, setReading] = useState<string | null>(null);

  const life = periodRange("all", since, today);
  const periods = availablePeriods(since, today);
  const bounds = periodRange(period, since, today);
  const range = zoomed ?? bounds;
  const { from, to } = range;
  const buckets = useMemo(() => buildBuckets(days, { from, to }, today), [days, from, to, today]);
  const totals = sumDays(days, range);
  const lines = SERIES.filter((item) => measures.includes(item.id));
  const shown = lines.filter((item) => !off.includes(item.id));
  const unit = bucketUnit(range);

  const between = (part: DayRange) => (part.from === part.to ? fullDay(locale, part.from) : t("span", rangeEnds(locale, part)));
  const note = (bucket: Bucket) =>
    bucket.unfinished ? t("unfinished") : bucket.cutTo ? t("cut", { days: nf.format(bucket.cutTo) }) : null;
  const read = useCallback((index: number | null) => setReading(index === null ? null : buckets[index].to), [buckets]);

  const show = (next: DayRange, byDrag = false) => {
    setDragging(byDrag);
    setZoomed(sameRange(next, bounds) ? null : next);
  };
  const canIn = daysIn(range) > MIN_WINDOW;
  const zoom = (factor: number) => {
    if (factor < 1 ? canIn : zoomed) show(zoomWindow(range, factor, reading, bounds));
  };
  const shift = (steps: number) => show(moveWindow(range, steps, bounds));

  const active = reading === null ? -1 : buckets.findIndex((bucket) => bucket.from <= reading && bucket.to >= reading);

  const onKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (event.key === "+" || event.key === "=") return zoom(0.5), true;
    if (event.key === "-" || event.key === "_") return zoom(2), true;
    if (event.key === "0") return show(bounds), true;
    if (!zoomed) return false;
    // At the edge of a zoomed part the arrows carry on into the next one.
    const left = event.key === "ArrowLeft" && active === 0 && from > bounds.from;
    const right = event.key === "ArrowRight" && active === buckets.length - 1 && to < bounds.to;
    if (!left && !right) return false;
    const next = moveWindow(range, left ? -1 : 1, bounds);
    show(next);
    setReading(left ? next.from : next.to);
    return true;
  };

  const best = busiestDay(days);
  const weekday = busiestWeekday(days, life);
  const last = buckets[buckets.length - 1];
  const half = Math.max(1, Math.floor(buckets.length / 2));
  const cells = (bucket: Bucket) => shown.map((item) => `${t(item.id)} ${nf.format(bucket[item.id])}`).join(", ");

  if (days.length === 0) {
    return (
      <div className="cmc">
        <div className="cmc-head"><h2>{t("title")}</h2></div>
        <p className="cmc-none">{t("empty")}</p>
      </div>
    );
  }

  return (
    <div className="cmc">
      <div className="cmc-head">
        <div>
          <h2>{t("title")}</h2>
          <p aria-live="polite">{between(range)}</p>
        </div>
        {periods.length > 1 && (
          <div className="cmc-seg" role="group" aria-label={t("period")}>
            {periods.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={item === period}
                onClick={() => { setPeriod(item); setZoomed(null); setReading(null); setDragging(false); }}
              >
                {t(`periods.${item}`)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="cmc-legend">
        {lines.length === 1 ? (
          <p className="cmc-one"><i style={{ background: lines[0].color }} aria-hidden="true" />{t(lines[0].id)} <b>{nf.format(totals[lines[0].id])}</b></p>
        ) : <div role="group" aria-label={t("lines")}>
          {lines.map((item) => {
            const on = !off.includes(item.id);
            const only = on && shown.length === 1;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={on}
                aria-disabled={only || undefined}
                title={only ? t("keepOne") : undefined}
                onClick={() => { if (!only) setOff(on ? [...off, item.id] : off.filter((id) => id !== item.id)); }}
              >
                <i style={{ background: item.color }} aria-hidden="true" />
                <span>{t(item.id)}</span>
                <b>{nf.format(totals[item.id])}</b>
              </button>
            );
          })}
        </div>}
        <button type="button" className="cmc-flip" onClick={() => setTable(!table)}>{table ? t("asGraph") : t("asTable")}</button>
      </div>

      {table ? (
        <div className="cmc-table" tabIndex={0} role="region" aria-label={t("title")}>
          <table>
            <caption className="cmc-sr">{t("title")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("when")}</th>
                {shown.map((item) => <th key={item.id} scope="col">{t(item.id)}</th>)}
              </tr>
            </thead>
            <tbody>
              {buckets.toReversed().map((bucket) => (
                <tr key={bucket.from}>
                  <th scope="row">{between(bucket)}{note(bucket) && <small>{note(bucket)}</small>}</th>
                  {shown.map((item) => <td key={item.id}>{nf.format(bucket[item.id])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <MetricPlot
          series={shown.map((item) => ({ ...item, values: buckets.map((bucket) => bucket[item.id]), fill: item.id === "views" }))}
          positions={buckets.map((_, index) => (buckets.length > 1 ? index / (buckets.length - 1) : 0.5))}
          formatValue={(value) => nf.format(value)}
          ticks={axisIndexes(buckets.length).map((tick) => ({ ...tick, label: axisDay(locale, buckets[tick.index].from, daysIn(range) > 400) }))}
          active={active < 0 ? null : active}
          onActive={read}
          card={(index) => (
            <>
              <strong>{between(buckets[index])}</strong>
              {shown.map((item) => (
                <span key={item.id}><i style={{ background: item.color }} /><span>{t(item.id)}</span><b>{nf.format(buckets[index][item.id])}</b></span>
              ))}
              {note(buckets[index]) && <em>{note(buckets[index])}</em>}
            </>
          )}
          label={t(lines.length === 1 ? "labelViews" : "label", { views: nf.format(totals.views), opens: nf.format(totals.opens), downloads: nf.format(totals.downloads) })}
          hint={t("keys")}
          valueText={(index) => [between(buckets[index]), cells(buckets[index]), note(buckets[index])].filter(Boolean).join(". ")}
          dashedEnd={last.unfinished && buckets.length > 1}
          view={windowShare(range, life)}
          still={dragging}
          onSelect={canIn ? (first, end) => {
            setReading(null);
            show(fitWindow({ from: buckets[first].from, to: buckets[end].to }, bounds));
          } : undefined}
          onKey={onKey}
        />
      )}

      <div className="cmc-track">{zoomed && !table && <WindowBar range={range} bounds={bounds} onMove={(next) => show(next, true)} />}</div>

      <div className="cmc-foot">
        <p>
          {last.unfinished && <span>{t(`open.${unit}`)}</span>}
          {!table && canIn && <span className="cmc-tip">{t("drag")}</span>}
        </p>
        <div className="cmc-zoom" role="group" aria-label={t("zoom")}>
          {zoomed && (
            <>
              <button type="button" className="cmc-whole" onClick={() => show(bounds)}>{t("whole")}</button>
              <button type="button" onClick={() => shift(-half)} disabled={from <= bounds.from} aria-label={t("earlier")} title={t("earlier")}><ChevronLeft aria-hidden="true" /></button>
              <button type="button" onClick={() => shift(half)} disabled={to >= bounds.to} aria-label={t("later")} title={t("later")}><ChevronRight aria-hidden="true" /></button>
            </>
          )}
          <button type="button" onClick={() => zoom(2)} disabled={!zoomed} aria-label={t("out")} title={t("out")}><Minus aria-hidden="true" /></button>
          <button type="button" onClick={() => zoom(0.5)} disabled={!canIn} aria-label={t("in")} title={t("in")}><Plus aria-hidden="true" /></button>
        </div>
      </div>

      {(best || busiestHour !== null || weekday !== null) && (
        <dl className="cmc-best">
          {best && <div><dt>{t("bestDay")}</dt><dd>{t("bestDayValue", { date: fullDay(locale, best.date), views: nf.format(best.views) })}</dd></div>}
          {busiestHour !== null && (
            <div><dt>{t("bestHours")}</dt><dd>{t("span", { a: hourText(locale, busiestHour), b: hourText(locale, busiestHour + 1) })}</dd></div>
          )}
          {weekday !== null && <div><dt>{t("bestWeekday")}</dt><dd>{t("weekday", { day: weekdayText(locale, weekday) })}</dd></div>}
        </dl>
      )}
    </div>
  );
}
