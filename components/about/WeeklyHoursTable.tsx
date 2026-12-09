// components/about/WeeklyHoursTable.tsx
//
// The weekly schedule on /about/timings, as a real semantic table.
//
// Why a table and not a stack of cards: this is genuinely tabular data (day ×
// hours). A <table> gives screen-reader users row/column navigation and
// announces the day header with each cell; a div grid gives them a flat run of
// text. The mobile treatment is the SAME table — narrowed, never a duplicated
// card list, because two DOM copies of the schedule is how the two drift apart.
//
// Data source: the weekly rows are derived from the PUBLISHED opening-hours
// settings, not hard-coded here — an edit in /admin/system-settings changes
// this table, the footer sentence and the JSON-LD together. Only the editorial
// rows the settings model has no field for (exam period, the 24/7 e-Library)
// come from lib/about/content.ts.
//
// "Today" is resolved in Asia/Phnom_Penh by the caller and passed in, so this
// component stays pure and the highlighted row can never follow the reader's
// device timezone.

import { dayName } from "@/lib/system-settings/hours";
import { groupWeeklySpec, minutesToHHMM } from "@/lib/about/schedule";
import { formatClock, localized, type AboutLocale } from "@/lib/about/format";
import type { SpecialScheduleRow } from "@/lib/about/types";
import { tableClass } from "./primitives";

type Row = {
  id: string;
  /** Rendered day label. */
  label: string;
  lang?: AboutLocale;
  /** JS weekday numbers this row covers, for the "today" highlight. */
  days: number[];
  hours: string | null;
  closed: boolean;
  alwaysOpen?: boolean;
};

export default function WeeklyHoursTable({
  spec,
  specialRows,
  locale,
  todayWeekday,
  labels,
}: {
  /** Published schema.org opening-hours spec, e.g. ["Mo-Fr 07:00-17:00"]. */
  spec: readonly string[];
  specialRows: SpecialScheduleRow[];
  locale: AboutLocale;
  /** 0 = Sunday, in Cambodia local time. */
  todayWeekday: number;
  labels: {
    caption: string;
    day: string;
    hours: string;
    closed: string;
    today: string;
    alwaysOpen: string;
    unavailable: string;
    /** Heading over the editorial rows (exam period). */
    special: string;
  };
}) {
  const { open, closedDays } = groupWeeklySpec(spec);
  const rows: Row[] = [];

  for (const group of open) {
    const first = dayName(locale, group.days[0]);
    const last = dayName(locale, group.days[group.days.length - 1]);
    rows.push({
      id: `open-${group.days.join("-")}`,
      label: group.days.length === 1 ? first : `${first} – ${last}`,
      lang: locale,
      days: group.days,
      hours: group.intervals
        .map((r) => {
          const from = formatClock(minutesToHHMM(r.open), locale);
          const to = formatClock(minutesToHHMM(r.close), locale);
          return from && to ? `${from} – ${to}` : null;
        })
        .filter(Boolean)
        .join(" · "),
      closed: false,
    });
  }

  if (closedDays.length > 0) {
    rows.push({
      id: `closed-${closedDays.join("-")}`,
      label: closedDays.map((d) => dayName(locale, d)).join(", "),
      lang: locale,
      days: closedDays,
      hours: null,
      closed: true,
    });
  }

  for (const special of specialRows) {
    const label = localized(special.label, locale);
    if (!label) continue;
    const from = special.hours ? formatClock(special.hours.open, locale) : null;
    const to = special.hours ? formatClock(special.hours.close, locale) : null;
    rows.push({
      id: special.id,
      label: label.text,
      lang: label.lang,
      // Editorial rows are never "today" — they are conditions, not weekdays.
      days: [],
      hours: special.alwaysOpen ? labels.alwaysOpen : from && to ? `${from} – ${to}` : null,
      closed: !special.alwaysOpen && !special.hours,
      alwaysOpen: special.alwaysOpen,
    });
  }

  if (rows.length === 0) {
    return (
      <p role="status" className="text-[15px] text-text-muted">
        {labels.unavailable}
      </p>
    );
  }

  const weekly = rows.filter((row) => row.days.length > 0);
  const special = rows.filter((row) => row.days.length === 0);

  return (
    <>
      {weekly.length > 0 && (
        <HoursTable rows={weekly} labels={labels} todayWeekday={todayWeekday} caption={labels.caption} />
      )}
      {special.length > 0 && (
        <>
          <h3 className="about-title mt-7 text-[14px] font-semibold text-text-heading">
            {labels.special}
          </h3>
          <div className="mt-1">
            <HoursTable rows={special} labels={labels} todayWeekday={todayWeekday} caption={labels.special} quietHead />
          </div>
        </>
      )}
    </>
  );
}

function HoursTable({
  rows,
  labels,
  todayWeekday,
  caption,
  quietHead = false,
}: {
  rows: Row[];
  labels: { day: string; hours: string; closed: string; today: string };
  todayWeekday: number;
  caption: string;
  /** Visually drop the column heads (the second table repeats the first's
   *  columns); they stay for screen readers. */
  quietHead?: boolean;
}) {
  return (
    <div className={tableClass.wrap}>
      <table className={tableClass.table}>
        <caption className="sr-only">{caption}</caption>
        <colgroup>
          <col className="w-[55%]" />
          <col className="w-[45%]" />
        </colgroup>
        <thead className={quietHead ? "sr-only" : undefined}>
          <tr>
            <th scope="col" className={tableClass.thCol}>
              {labels.day}
            </th>
            <th scope="col" className={tableClass.thCol}>
              {labels.hours}
            </th>
          </tr>
        </thead>
        <tbody className={quietHead ? "[&>tr:first-child>*]:border-t [&>tr:first-child>*]:border-divider" : undefined}>
          {rows.map((row) => {
            const isToday = row.days.includes(todayWeekday);
            return (
              <tr key={row.id}>
                {/* scope="row" makes the day the header for its hours cell. */}
                <th scope="row" className={tableClass.thRow}>
                  <span lang={row.lang} className="about-wrap">
                    {row.label}
                  </span>
                  {/* "Today" is a word, not a tint: colour alone would be
                      colour-only information. */}
                  {isToday && (
                    <span className="ml-2.5 text-[12px] font-semibold text-brand">{labels.today}</span>
                  )}
                </th>
                <td className={`${tableClass.td} tabular-nums`}>
                  {row.closed ? (
                    <span className="text-text-muted">{labels.closed}</span>
                  ) : isToday ? (
                    <strong className="font-semibold">{row.hours}</strong>
                  ) : (
                    row.hours
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
