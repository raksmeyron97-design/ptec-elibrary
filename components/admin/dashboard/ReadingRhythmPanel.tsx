import type { CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { WeekdayRhythm } from "@/lib/admin/overview-library";
import DashPanel from "./DashPanel";
import { dateTimeFormat, middayOf, numberFormat } from "./formatters";

/** A Monday, so days[i] is this date plus i days. */
const REFERENCE_MONDAY_MS = Date.parse("2026-09-28T00:00:00Z");

const dayOf = (i: number) => new Date(REFERENCE_MONDAY_MS + i * 86_400_000).toISOString().slice(0, 10);

/**
 * "Busiest reading days": detail views added up per weekday over the period.
 * It answers a question the chart cannot: when to publish, or when somebody
 * should be there to answer readers.
 *
 * The busiest day is the one navy bar. `rhythm === null` (an hourly range, or
 * under a week) says why there is no chart instead of drawing seven empty bars
 * that would read as "nobody reads on Tuesdays".
 */
export default function ReadingRhythmPanel({ rhythm }: { rhythm: WeekdayRhythm | null }) {
  const t = useTranslations("adminDashboard.library.rhythm");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const long = dateTimeFormat(locale, { weekday: "long" });
  const nameOf = (i: number) => long.format(middayOf(dayOf(i)));
  const max = rhythm ? Math.max(1, ...rhythm.days.map((d) => d.total)) : 1;

  return (
    <DashPanel id="rhythm" title={t("title")}>
      {rhythm === null ? (
        <p className="dash-none">{t("needsWeek")}</p>
      ) : rhythm.total === 0 ? (
        <p className="dash-none">{t("empty")}</p>
      ) : (
        <>
          <ul className="dash-days">
            {rhythm.days.map((d, i) => (
              <li
                key={d.weekday}
                className="dash-day"
                data-top={i === rhythm.busiest ? "" : undefined}
                style={{ "--i": i } as CSSProperties}
              >
                <span className="sr-only">{t("bar", { day: nameOf(i), count: nf.format(d.total) })}</span>
                <span aria-hidden="true">{nameOf(i)}</span>
                <i style={{ width: `${(d.total / max) * 100}%` }} aria-hidden="true" />
                <span aria-hidden="true">{nf.format(d.total)}</span>
              </li>
            ))}
          </ul>
          <p className="dash-note mt-4">
            {rhythm.busiest !== null && <span>{t("busiest", { day: nameOf(rhythm.busiest) })}</span>}
            {rhythm.weekendPct !== null && <> {t("weekend", { pct: rhythm.weekendPct })}</>}
          </p>
        </>
      )}
    </DashPanel>
  );
}
