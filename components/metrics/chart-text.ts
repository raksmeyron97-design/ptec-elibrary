import { dateTimeFormat, middayOf } from "@/components/admin/dashboard/formatters";
import { addDays, type DayRange } from "@/lib/metrics/series";

const FULL = { day: "numeric", month: "short", year: "numeric" } as const;
const SHORT = { day: "numeric", month: "short" } as const;
const MONTH = { month: "short", year: "numeric" } as const;

export const fullDay = (locale: string, day: string) => dateTimeFormat(locale, FULL).format(middayOf(day));

/** The two ends of a range. The year is said once when both share it. */
export function rangeEnds(locale: string, { from, to }: DayRange): { a: string; b: string } {
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return { a: dateTimeFormat(locale, sameYear ? SHORT : FULL).format(middayOf(from)), b: fullDay(locale, to) };
}

/** Below the graph: days, or months with their year once days would repeat. */
export const axisDay = (locale: string, day: string, long: boolean) =>
  dateTimeFormat(locale, long ? MONTH : SHORT).format(middayOf(day));

/** 19 as "7 PM". Browsers disagree on the space before PM. */
export const hourText = (locale: string, hour: number) =>
  dateTimeFormat(locale, { hour: "numeric" })
    .format(new Date(`2026-01-01T${String(hour % 24).padStart(2, "0")}:00:00+07:00`))
    .replace(/\s/g, " ");

/** 0 is Sunday; 4 January 2026 was one. */
export const weekdayText = (locale: string, weekday: number) =>
  dateTimeFormat(locale, { weekday: "long" }).format(middayOf(addDays("2026-01-04", weekday)));

/** Points that get a label: at most seven, every second one dropped when narrow. */
export function axisIndexes(count: number): { index: number; extra: boolean }[] {
  const slots = Math.min(7, count);
  if (slots <= 1) return count ? [{ index: 0, extra: false }] : [];
  const every = Math.max(1, Math.round((count - 1) / (slots - 1)));
  const picked: { index: number; extra: boolean }[] = [];
  for (let index = 0; index < count; index += every) picked.push({ index, extra: picked.length % 2 === 1 });
  return picked;
}
