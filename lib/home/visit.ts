// lib/home/visit.ts — the homepage "Library now" band's weekly hours table.
//
// Pure. Built from the PUBLISHED opening-hours spec (System Settings → Hours),
// the same data the footer, /about/timings and the JSON-LD read, and grouped
// by the same rule /about/timings uses (groupWeeklySpec: consecutive days
// sharing identical windows collapse into one row). Nothing here is typed in.

import { groupWeeklySpec, minutesToHHMM } from "@/lib/about/schedule";
import { formatClock } from "@/lib/about/format";
import { dayName } from "@/lib/system-settings/hours";

export type VisitRow = {
  /** "Monday – Friday", or a single day. */
  days: string;
  /** "7:00 AM – 5:00 PM" (Khmer: 24-hour), several windows joined by ", ". */
  hours: string;
};

export type VisitSchedule = {
  open: VisitRow[];
  /** Names of the days with no opening window, Mon→Sun. */
  closedDays: string[];
};

export function weeklyRows(spec: readonly string[], locale: "en" | "km"): VisitSchedule {
  const { open, closedDays } = groupWeeklySpec(spec);
  const clock = (minutes: number) => formatClock(minutesToHHMM(minutes), locale);
  return {
    open: open.map((group) => {
      const first = group.days[0];
      const last = group.days[group.days.length - 1];
      const days =
        group.days.length > 1
          ? `${dayName(locale, first)} – ${dayName(locale, last)}`
          : dayName(locale, first);
      const hours = group.intervals
        .flatMap((r) => {
          const from = clock(r.open);
          const to = clock(r.close);
          return from && to ? [`${from} – ${to}`] : [];
        })
        .join(", ");
      return { days, hours };
    }),
    closedDays: closedDays.map((d) => dayName(locale, d)),
  };
}
