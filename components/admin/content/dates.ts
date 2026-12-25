import { dateTimeFormat } from "@/components/admin/dashboard/formatters";

function format(iso: string | null | undefined, locale: string, options: Intl.DateTimeFormatOptions): string {
  const date = iso ? new Date(iso) : null;
  return date && Number.isFinite(date.getTime()) ? dateTimeFormat(locale, options).format(date) : "–";
}

/** "5 Jan 2027" in the library's own time zone. */
export const day = (iso: string | null | undefined, locale: string) =>
  format(iso, locale, { day: "numeric", month: "short", year: "numeric" });

/** "5 Jan 2027, 8:00 AM" in the library's own time zone. */
export const dayTime = (iso: string | null | undefined, locale: string) =>
  format(iso, locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/* Date-and-time boxes hold Phnom Penh time (UTC+7 all year), as every date on
   these pages does, whatever clock the admin's computer keeps. */
const OFFSET_MS = 7 * 60 * 60_000;

/** A stored time as `<input type="datetime-local">` writes it. */
export function toTimeInput(iso: string | null | undefined): string {
  const time = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(time) ? new Date(time + OFFSET_MS).toISOString().slice(0, 16) : "";
}

/** The time to store for what such a box holds. */
export function fromTimeInput(value: string): string | null {
  const time = value ? new Date(`${value}Z`).getTime() : NaN;
  return Number.isFinite(time) ? new Date(time - OFFSET_MS).toISOString() : null;
}
