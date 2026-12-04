import type React from "react";
import { useLocale, useTranslations } from "next-intl";
import type { WeekdayRhythm } from "@/lib/admin/overview-library";
import DashPanel from "./DashPanel";
import { dateTimeFormat, middayOf, numberFormat } from "./formatters";

/** A Monday, so days[i] is this date plus i days. */
const REFERENCE_MONDAY_MS = Date.parse("2026-09-28T00:00:00Z");

const dayOf = (i: number) => new Date(REFERENCE_MONDAY_MS + i * 86_400_000).toISOString().slice(0, 10);

/**
 * "Busiest reading days" — detail views summed per weekday over the period.
 * It answers a scheduling question the trend line cannot: when to publish a
 * new-arrivals post, or when a staff member watching the chat is most useful.
 *
 * One series, the busiest bar in the brand navy and the rest in its tint, so
 * the answer is the only emphasised mark. The figures sit above each bar as
 * text, and the chart is also a real list, so nothing depends on bar height
 * alone. `rhythm === null` (hourly range, or under a week) says why there is
 * no chart instead of drawing seven empty bars that would read as "nobody
 * reads on Tuesdays".
 */
export default function ReadingRhythmPanel({ rhythm }: { rhythm: WeekdayRhythm | null }) {
  const t = useTranslations("adminDashboard.library.rhythm");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const short = dateTimeFormat(locale, { weekday: "short" });
  const long = dateTimeFormat(locale, { weekday: "long" });

  const max = rhythm ? Math.max(...rhythm.days.map((d) => d.total)) : 0;
  const average = rhythm ? rhythm.total / rhythm.days.length : 0;
  // Every height is a share of the busiest day, so the tallest bar fills the
  // plot and the average line sits at its true proportion of it.
  const share = (n: number) => (max > 0 ? n / max : 0);

  return (
    <DashPanel id="rhythm" title={t("title")} subtitle={t("subtitle")} bodyClassName="dash-panel-body flex flex-col">
      {rhythm === null ? (
        <p className="my-auto py-6 text-center text-sm text-text-muted">{t("needsWeek")}</p>
      ) : rhythm.total === 0 ? (
        <p className="my-auto py-6 text-center text-sm text-text-muted">{t("empty")}</p>
      ) : (
        <>
          {/* The average line's key — outside the plot, so its figure can
              never sit on top of a bar's. */}
          <p className="dash-rhythm-key" aria-hidden="true">
            {t("average", { count: nf.format(Math.round(average)) })}
          </p>
          <div className="dash-rhythm">
            {/* The chart is also a real list: each item names its day and its
                count for assistive technology, so nothing depends on bar
                height alone. */}
            <ul className="dash-rhythm-plot">
              {rhythm.days.map((d, i) => {
                const top = i === rhythm.busiest;
                const name = long.format(middayOf(dayOf(i)));
                return (
                  <li
                    key={d.weekday}
                    className="dash-rhythm-col"
                    data-top={top ? "" : undefined}
                    style={{ "--i": i, "--h": share(d.total) } as React.CSSProperties}
                  >
                    <span className="sr-only">{t("bar", { day: name, count: nf.format(d.total) })}</span>
                    <span className="dash-rhythm-value" aria-hidden="true">{nf.format(d.total)}</span>
                    <span className="dash-rhythm-bar" aria-hidden="true" />
                  </li>
                );
              })}
            </ul>
            <div
              className="dash-rhythm-avg"
              style={{ "--h": share(average) } as React.CSSProperties}
              aria-hidden="true"
            />
          </div>
          <div className="dash-rhythm-days" aria-hidden="true">
            {rhythm.days.map((d, i) => (
              <span key={d.weekday} data-top={i === rhythm.busiest ? "" : undefined}>
                {short.format(middayOf(dayOf(i)))}
              </span>
            ))}
          </div>
          <p className="shrink-0 border-t border-[var(--dash-line-subtle)] pt-3 text-xs leading-[18px] text-text-muted">
            {rhythm.busiest !== null && (
              <strong className="font-semibold text-text-heading">
                {t("busiest", { day: long.format(middayOf(dayOf(rhythm.busiest))) })}
              </strong>
            )}
            {rhythm.weekendPct !== null && <> {t("weekend", { pct: rhythm.weekendPct })}</>}
          </p>
        </>
      )}
    </DashPanel>
  );
}
