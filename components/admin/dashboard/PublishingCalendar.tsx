import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { OverviewData } from "@/lib/admin/intelligence";
import type { ScheduledItem } from "@/lib/admin/collection-pulse";
import { WEEKDAYS, monthGrid } from "@/lib/admin/overview-library";
import DashPanel from "./DashPanel";
import { dateTimeFormat, middayOf, phnomPenhDay } from "./formatters";

/** A Monday, so WEEKDAYS[i] is this date plus i days. */
const REFERENCE_MONDAY = "2026-09-28";

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Which days of the month content went live (gold line), which days something
 * is scheduled to (navy line), and the next scheduled items under the grid.
 *
 * The month is the one the selected period ends in, so the calendar and the
 * chart describe the same stretch of time. A table, because a month is a
 * table: screen readers can move by week and by weekday, and every day says
 * what happened on it.
 */
export default function PublishingCalendar({
  publishing,
  scheduled,
  scheduledAllowed,
  editable,
}: {
  publishing: OverviewData["publishing"];
  /** Null = could not be read (or not permitted, see `scheduledAllowed`). */
  scheduled: ScheduledItem[] | null;
  /** False when the viewer may open none of the scheduled types: the
   *  "Coming up" list is then left out rather than reported as failed. */
  scheduledAllowed: boolean;
  editable: Partial<Record<ScheduledItem["type"], boolean>>;
}) {
  const t = useTranslations("adminDashboard.library.calendar");
  const locale = useLocale();

  const counts = new Map(publishing.days.map((d) => [d.date, d.count]));
  const scheduledDays = new Set(
    (scheduled ?? []).map((s) => phnomPenhDay(s.at)).filter((d): d is string => !!d),
  );
  const cells = monthGrid(publishing.month);
  const weeks: typeof cells[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const monthName = dateTimeFormat(locale, { month: "long", year: "numeric" }).format(
    middayOf(`${publishing.month}-15`),
  );
  const weekdayShort = dateTimeFormat(locale, { weekday: "short" });
  const weekdayLong = dateTimeFormat(locale, { weekday: "long" });
  const dayLong = dateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" });
  const dayShort = dateTimeFormat(locale, { day: "numeric", month: "short" });
  const dayNumber = dateTimeFormat(locale, { day: "numeric" });

  return (
    <DashPanel id="calendar" title={t("title")}>
      <p className="dash-note">{t("subtitle", { count: publishing.days.length, month: monthName })}</p>
      <table className="dash-cal">
        <caption className="sr-only">{monthName}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((w, i) => {
              const day = middayOf(addDays(REFERENCE_MONDAY, i));
              return (
                <th key={w} scope="col">
                  <abbr title={weekdayLong.format(day)} className="no-underline">
                    {weekdayShort.format(day)}
                  </abbr>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].date}>
              {week.map((cell) => {
                const count = cell.inMonth ? (counts.get(cell.date) ?? 0) : 0;
                const isToday = cell.date === publishing.today;
                const isScheduled = scheduledDays.has(cell.date);
                return (
                  <td
                    key={cell.date}
                    data-out={cell.inMonth ? undefined : ""}
                    data-today={isToday ? "" : undefined}
                    data-published={count > 0 ? "" : undefined}
                    data-scheduled={isScheduled ? "" : undefined}
                  >
                    <span className="dash-cal-num" aria-hidden="true">
                      {dayNumber.format(middayOf(cell.date))}
                    </span>
                    {cell.inMonth && (
                      <span className="sr-only">
                        {t("dayLabel", { date: dayLong.format(middayOf(cell.date)), count })}
                        {isToday ? ` · ${t("today")}` : ""}
                        {isScheduled ? ` · ${t("scheduled")}` : ""}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="dash-small mt-2 flex gap-4" aria-hidden="true">
        <span className="dash-cal-key" data-published="">{t("published")}</span>
        <span className="dash-cal-key" data-scheduled="">{t("scheduled")}</span>
      </p>

      {scheduledAllowed && (
        <div className="mt-4">
          <h3 className="font-bold">{t("comingUp")}</h3>
          {scheduled === null ? (
            <p className="dash-note">{t("scheduledUnavailable")}</p>
          ) : scheduled.length === 0 ? (
            <p className="dash-note">{t("nothingScheduled")}</p>
          ) : (
            <ul className="dash-list">
              {scheduled.map((s) => {
                const inner = (
                  <>
                    <span className="dash-item-main">
                      <span className="dash-item-title" dir="auto">
                        {s.title}
                      </span>
                      <span className="dash-small">{t(`type.${s.type}`)}</span>
                    </span>
                    <time dateTime={s.at} className="dash-small">
                      {dayShort.format(new Date(s.at))}
                    </time>
                  </>
                );
                return (
                  <li key={`${s.type}:${s.id}`}>
                    {editable[s.type] ? (
                      <Link href={s.editHref} className="dash-item">
                        {inner}
                      </Link>
                    ) : (
                      <div className="dash-item">{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </DashPanel>
  );
}
