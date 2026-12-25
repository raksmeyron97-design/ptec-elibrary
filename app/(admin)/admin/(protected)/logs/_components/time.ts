// Timestamps of /admin/logs.
//
// Both texts come from the dashboard's formatters: Chrome has no Khmer date
// data, so Intl with "km" answered in English in the browser and in Khmer on
// the server, and React threw the server's page away.
//
// The reference instant is the server's own query bound, never Date.now(): the
// server renders this tree too, so a row could say "59 minutes ago" there and
// "1 hour ago" in the browser.

import { dateTimeFormat, relativeFromNow } from "@/components/admin/dashboard/formatters";

export type TimeParts = { relative: string; exact: string };

export function createTimeFormatter(
  locale: string,
  /** The server's query end bound. */
  anchorIso: string,
  justNow: string,
): (iso: string) => TimeParts {
  const anchor = Date.parse(anchorIso);
  const exactFormat = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

  return (iso) => {
    const at = Date.parse(iso);
    if (Number.isNaN(at)) return { relative: "—", exact: "—" };
    const exact = exactFormat.format(at);
    // An event written while the page was being read is "just now" as well.
    return { relative: Number.isNaN(anchor) || anchor - at < 60_000 ? justNow : relativeFromNow(locale, iso, anchor), exact };
  };
}

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Phnom_Penh" });

/** The clock in "Updated {time}": digits only, so the same in both languages. */
export function formatClock(iso: string): string {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? "" : CLOCK.format(at);
}
