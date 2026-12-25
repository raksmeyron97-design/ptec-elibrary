import { phnomPenhDay } from "@/components/admin/dashboard/formatters";
import { MIN_GROUP, type MetricDay, type MetricReading, type MetricSplit, type MetricTotals } from "./types";

/** One row of content_daily_metrics, as far as the pages use it. */
export type DailyRow = {
  date: string;
  viewers: number;
  reader_opens: number;
  downloads: number;
  by_entry: Record<string, number>;
  by_country: Record<string, number>;
  by_device: Record<string, number>;
  by_locale: Record<string, number>;
};

export type SplitField = "by_entry" | "by_country" | "by_device" | "by_locale";

/** An hour read from fewer views than this is chance. */
export const MIN_HOUR_VIEWS = 50;

/** Oldest day first. `viewers`, not `views`: one person counts once a day.
 *  Rows of several records on one day are added up. */
export function daysOf(rows: DailyRow[]): MetricDay[] {
  const byDate = new Map<string, MetricDay>();
  for (const r of rows) {
    const day = byDate.get(r.date) ?? { date: r.date, views: 0, opens: 0, downloads: 0 };
    day.views += r.viewers;
    day.opens += r.reader_opens;
    day.downloads += r.downloads;
    byDate.set(r.date, day);
  }
  return [...byDate.values()]
    .filter((d) => d.views || d.opens || d.downloads)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function totalsOf(days: MetricDay[]): MetricTotals {
  const total = { views: 0, opens: 0, downloads: 0 };
  for (const d of days) {
    total.views += d.views;
    total.opens += d.opens;
    total.downloads += d.downloads;
  }
  return total;
}

/** Largest part first, equal parts by key so the order never jumps. */
export function splitOf(rows: DailyRow[], field: SplitField): MetricSplit {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const [key, n] of Object.entries(row[field] ?? {})) {
      if (n > 0) counts.set(key, (counts.get(key) ?? 0) + n);
    }
  }
  const parts = [...counts]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  return { parts, recorded: parts.reduce((sum, p) => sum + p.count, 0) };
}

/** The first day that recorded anything in this split. */
export function firstRecordedDay(rows: DailyRow[], field: SplitField): string | null {
  let first: string | null = null;
  for (const row of rows) {
    if ((first === null || row.date < first) && Object.values(row[field] ?? {}).some((n) => n > 0)) first = row.date;
  }
  return first;
}

/** How far readers got, from the furthest point of each (0 to 100). */
export function readingOf(furthest: number[]): MetricReading | null {
  const readers = furthest.length;
  if (readers < MIN_GROUP) return null;
  const reached = (percent: number) => furthest.filter((p) => p >= percent).length;
  return {
    readers,
    reach: Array.from({ length: 11 }, (_, i) => ({ percent: i * 10, share: (reached(i * 10) / readers) * 100 })),
    finished: reached(100),
  };
}

/** The Phnom Penh hour with most views. The earlier hour wins a tie. */
export function busiestHourOf(viewedAt: string[]): number | null {
  if (viewedAt.length < MIN_HOUR_VIEWS) return null;
  const hours = new Array<number>(24).fill(0);
  // Cambodia is UTC+7 all year.
  for (const at of viewedAt) hours[(new Date(at).getUTCHours() + 7) % 24]++;
  return hours.indexOf(Math.max(...hours));
}

/** The day a record's graph starts: when it was added, or its first count if
 *  that is older (a record imported again keeps its id and its history). */
export function startDay(addedAt: string, days: MetricDay[], today: string): string {
  const added = phnomPenhDay(addedAt) ?? today;
  return days.length > 0 && days[0].date < added ? days[0].date : added;
}
