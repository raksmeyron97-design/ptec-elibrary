import type { MetricDay, MetricTotals } from "./types";

/**
 * Periods, zoom windows and buckets of a metrics graph.
 *
 * A day is a plain "YYYY-MM-DD" string that is already a Phnom Penh day. The
 * maths runs on whole UTC days, so no time zone can move one.
 */

export type DayRange = { from: string; to: string };
export type BucketUnit = "day" | "week" | "month";
export type Period = "30d" | "first90" | "6m" | "12m" | "all";

export type Bucket = DayRange &
  MetricTotals & {
    /** Today is in it, so its numbers can still grow. */
    unfinished: boolean;
    /** Days counted, when the range ends before the bucket is full. */
    cutTo: number | null;
  };

const DAY_MS = 86_400_000;
/** Closest zoom. */
export const MIN_WINDOW = 7;
/** Most days drawn one by one, and most drawn as weeks. Whole weeks both, so
 *  that rounding a window up to full weeks never changes its unit. */
const MAX_DAILY = 56;
const MAX_WEEKLY = 294;

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const dayAt = (number: number) => new Date(number * DAY_MS).toISOString().slice(0, 10);

export const addDays = (day: string, count: number) => dayAt(dayNumber(day) + count);

/** 31 January plus one month is the last day of February. */
export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return dayAt(Date.UTC(year, month - 1 + count, Math.min(date, last)) / DAY_MS);
}

/** Both ends count. */
export const daysIn = ({ from, to }: DayRange) => dayNumber(to) - dayNumber(from) + 1;

export const sameRange = (a: DayRange, b: DayRange) => a.from === b.from && a.to === b.to;

const step = (day: string, unit: BucketUnit, count: number) =>
  unit === "month" ? addMonths(day, count) : addDays(day, unit === "week" ? count * 7 : count);

/* ── Periods ─────────────────────────────────────────────────────────── */

export function periodRange(period: Period, since: string, today: string): DayRange {
  switch (period) {
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "first90":
      return { from: since, to: addDays(since, 89) };
    case "6m":
      // 26 whole weeks, so that no week of the graph is cut short.
      return { from: addDays(today, -181), to: today };
    case "12m":
      return { from: addMonths(addDays(today, 1), -12), to: today };
    case "all":
      return { from: since <= today ? since : today, to: today };
  }
}

/** The periods shorter than the record's life, and always the total. */
export function availablePeriods(since: string, today: string): Period[] {
  const life = daysIn(periodRange("all", since, today));
  return (["30d", "first90", "6m", "12m", "all"] as const).filter(
    (period) => period === "all" || daysIn(periodRange(period, since, today)) < life,
  );
}

/* ── Buckets ─────────────────────────────────────────────────────────── */

export function bucketUnit(range: DayRange): BucketUnit {
  const days = daysIn(range);
  return days <= MAX_DAILY ? "day" : days <= MAX_WEEKLY ? "week" : "month";
}

/** First days of the buckets. They count from the start of the range and not
 *  from Mondays or the 1st: a cut first bucket would look like a fall in views. */
function bucketStarts(range: DayRange, unit: BucketUnit): string[] {
  const end = addDays(range.to, 1);
  if (unit === "month") {
    // A range that is whole months back from its end is cut from the end:
    // counting on from 28 February would miss a leap day.
    const months = Math.round(daysIn(range) / 30.44);
    if (addMonths(end, -months) === range.from) {
      return Array.from({ length: months }, (_, index) => addMonths(end, index - months));
    }
  }
  const starts: string[] = [];
  for (let index = 0, day = range.from; day < end; index++, day = step(range.from, unit, index)) starts.push(day);
  return starts;
}

export function sumDays(days: readonly MetricDay[], range: DayRange): MetricTotals {
  const total = { views: 0, opens: 0, downloads: 0 };
  for (const day of days) {
    if (day.date < range.from || day.date > range.to) continue;
    total.views += day.views;
    total.opens += day.opens;
    total.downloads += day.downloads;
  }
  return total;
}

/** Every bucket of the range. A day with no row counts as 0. */
export function buildBuckets(days: readonly MetricDay[], range: DayRange, today: string): Bucket[] {
  const unit = bucketUnit(range);
  const starts = bucketStarts(range, unit);
  return starts.map((from, index) => {
    const to = index + 1 < starts.length ? addDays(starts[index + 1], -1) : range.to;
    const full = addDays(step(from, unit, 1), -1);
    const unfinished = from <= today && to >= today;
    const last = index === starts.length - 1;
    return {
      from,
      to,
      ...sumDays(days, { from, to }),
      unfinished,
      cutTo: last && !unfinished && to < full ? daysIn({ from, to }) : null,
    };
  });
}

/* ── Zoom windows ────────────────────────────────────────────────────── */

/** A window inside `bounds`, at least MIN_WINDOW long and in whole buckets
 *  wherever the bounds leave room for them. */
export function fitWindow(range: DayRange, bounds: DayRange): DayRange {
  const first = dayNumber(bounds.from);
  const last = dayNumber(bounds.to);
  const length = Math.min(last - first + 1, Math.max(MIN_WINDOW, daysIn(range)));
  const from = Math.min(last - length + 1, Math.max(first, dayNumber(range.from)));
  const fitted = { from: dayAt(from), to: dayAt(from + length - 1) };

  const unit = bucketUnit(fitted);
  if (unit === "day") return fitted;
  const count = bucketStarts(fitted, unit).length;
  const to = addDays(step(fitted.from, unit, count), -1);
  if (to <= bounds.to) return { from: fitted.from, to };
  const back = step(addDays(bounds.to, 1), unit, -count);
  return { from: back > bounds.from ? back : bounds.from, to: bounds.to };
}

/** Half as long (factor 0.5) or twice (2), around a day. */
export function zoomWindow(range: DayRange, factor: number, around: string | null, bounds: DayRange): DayRange {
  const length = Math.max(MIN_WINDOW, Math.round(daysIn(range) * factor));
  const middle = around ?? addDays(range.from, Math.floor(daysIn(range) / 2));
  const from = addDays(middle, -Math.floor(length / 2));
  return fitWindow({ from, to: addDays(from, length - 1) }, bounds);
}

/** Moves by whole buckets, so that a week keeps its days, and stops at the ends. */
export function moveWindow(range: DayRange, buckets: number, bounds: DayRange): DayRange {
  const unit = bucketUnit(range);
  const count = bucketStarts(range, unit).length;
  const from = step(range.from, unit, buckets);
  const to = addDays(step(from, unit, count), -1);
  if (from < bounds.from) return fitWindow({ from: bounds.from, to: addDays(bounds.from, daysIn(range) - 1) }, bounds);
  if (to > bounds.to) return fitWindow({ from: addDays(bounds.to, 1 - daysIn(range)), to: bounds.to }, bounds);
  return { from, to };
}

/** Where a window sits in a longer range: 0 is its start, 1 its end. */
export function windowShare(range: DayRange, bounds: DayRange): { start: number; end: number } {
  const total = daysIn(bounds);
  const start = (dayNumber(range.from) - dayNumber(bounds.from)) / total;
  return { start, end: start + daysIn(range) / total };
}

/* ── Busiest ─────────────────────────────────────────────────────────── */

/** The latest of the best days. One view a day has no busiest day. */
export function busiestDay(days: readonly MetricDay[]): MetricDay | null {
  let best: MetricDay | null = null;
  for (const day of days) {
    if (day.views < 2) continue;
    if (!best || day.views > best.views || (day.views === best.views && day.date > best.date)) best = day;
  }
  return best;
}

/** 0 is Sunday. Null on a tie, and before each weekday has come round twice. */
export function busiestWeekday(days: readonly MetricDay[], range: DayRange): number | null {
  if (daysIn(range) < 14) return null;
  const sums = new Array<number>(7).fill(0);
  // Day 0 of 1970 was a Thursday.
  for (const day of days) sums[(dayNumber(day.date) + 4) % 7] += day.views;
  const best = Math.max(...sums);
  if (best === 0 || sums.filter((sum) => sum === best).length > 1) return null;
  return sums.indexOf(best);
}

/* ── Reading ─────────────────────────────────────────────────────────── */

type ReachPoint = { percent: number; share: number };

/** Every reader has reached 0 %. */
export function reachPoints(reach: readonly ReachPoint[]): ReachPoint[] {
  const sorted = [...reach].sort((a, b) => a.percent - b.percent);
  return sorted[0]?.percent === 0 ? sorted : [{ percent: 0, share: 100 }, ...sorted];
}

/** How far half of the readers get, 0 to 100, read off the drawn line. */
export function halfReach(points: readonly ReachPoint[]): number {
  for (let index = 1; index < points.length; index++) {
    const before = points[index - 1];
    const after = points[index];
    if (after.share >= 50) continue;
    if (before.share <= 50) return before.percent;
    const part = (before.share - 50) / (before.share - after.share);
    return Math.round(before.percent + part * (after.percent - before.percent));
  }
  return points.at(-1)?.percent ?? 0;
}
