/**
 * Cached Intl formatters for the dashboard.
 *
 * Constructing an `Intl.*Format` is one of the more expensive things a render
 * can do, and every dashboard panel needs the same handful of them. These are
 * memoised at module scope by locale (plus options, where they vary), which is
 * safe: formatters are stateless and the cache key fully determines behaviour.
 */

import { KHMER_MONTHS } from "@/lib/short-date";

const APP_TZ = "Asia/Phnom_Penh";

/** next-intl locales map to BCP-47 tags for Intl. */
export function intlLocale(locale: string): string {
  return locale === "km" ? "km-KH" : "en-US";
}

const numberFormats = new Map<string, Intl.NumberFormat>();

export function numberFormat(locale: string): Intl.NumberFormat {
  const tag = intlLocale(locale);
  let f = numberFormats.get(tag);
  if (!f) {
    f = new Intl.NumberFormat(tag);
    numberFormats.set(tag, f);
  }
  return f;
}

/**
 * Khmer dates come from the tables below, never from Intl.
 *
 * Chrome ships no Khmer locale data: on a Khmer page its Intl answers in
 * English, while the server answers in Khmer. The reader saw "yesterday" in
 * the middle of a Khmer row, and React threw the server's page away because
 * the two texts differed.
 */
const KHMER_WEEKDAYS: Record<string, string> = {
  Sun: "អាទិត្យ",
  Mon: "ចន្ទ",
  Tue: "អង្គារ",
  Wed: "ពុធ",
  Thu: "ព្រហស្បតិ៍",
  Fri: "សុក្រ",
  Sat: "សៅរ៍",
};

/** The parts `Intl` works out correctly everywhere (the zone, the numbers),
 *  put together the Khmer way: "ព្រហស្បតិ៍ 24 ធ្នូ 2026, 09:05 PM". */
function khmerDateFormat(options: Intl.DateTimeFormatOptions): DateFormatter {
  const { weekday, month, hour, minute, ...rest } = options;
  const zone = { timeZone: APP_TZ, ...rest };
  const hasDate = Boolean(weekday || month || rest.day || rest.year);
  const date = new Intl.DateTimeFormat("en-US", {
    ...zone,
    weekday: weekday && "short",
    month: month && "numeric",
  });
  const time = hour ? new Intl.DateTimeFormat("en-US", { timeZone: zone.timeZone, hour, minute }) : null;
  return {
    format(value) {
      const words: string[] = [];
      if (hasDate) {
        const part = Object.fromEntries(date.formatToParts(value).map((p) => [p.type, p.value]));
        if (weekday) words.push(weekday === "short" && part.weekday === "Thu" ? "ព្រហ" : KHMER_WEEKDAYS[part.weekday]);
        if (rest.day) words.push(part.day);
        if (month) words.push(KHMER_MONTHS[Number(part.month) - 1]);
        if (rest.year) words.push(part.year);
      }
      // Some engines put a narrow no-break space before AM/PM, others a space.
      const clock = time?.format(value).replace(/\s/g, " ");
      return [words.join(" "), clock].filter(Boolean).join(", ");
    },
  };
}

export type DateFormatter = { format(value?: Date | number): string };

const dateTimeFormats = new Map<string, DateFormatter>();

/** Always resolved in the library's own timezone, never the server's. */
export function dateTimeFormat(locale: string, options: Intl.DateTimeFormatOptions): DateFormatter {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = dateTimeFormats.get(key);
  if (!f) {
    f =
      locale === "km"
        ? khmerDateFormat(options)
        : new Intl.DateTimeFormat(intlLocale(locale), { timeZone: APP_TZ, ...options });
    dateTimeFormats.set(key, f);
  }
  return f;
}

const ENGLISH_RELATIVE = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });
const KHMER_UNIT = { day: "ថ្ងៃ", hour: "ម៉ោង", minute: "នាទី" } as const;

function ago(locale: string, count: number, unit: keyof typeof KHMER_UNIT): string {
  if (locale !== "km") return ENGLISH_RELATIVE.format(-count, unit);
  if (unit === "day" && count === 1) return "ម្សិលមិញ";
  return `${count} ${KHMER_UNIT[unit]}មុន`;
}

/**
 * "3 days ago" / "18 minutes ago" relative to a fixed reference time.
 *
 * `now` is passed in (never read from the clock) so a server render and the
 * client hydration that follows it produce identical text.
 */
export function relativeFromNow(locale: string, iso: string, now: number): string {
  const diff = now - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const days = Math.floor(diff / 86_400_000);
  if (days >= 1) return ago(locale, days, "day");
  const hours = Math.floor(diff / 3_600_000);
  if (hours >= 1) return ago(locale, hours, "hour");
  return ago(locale, Math.max(1, Math.floor(diff / 60_000)), "minute");
}

const PHNOM_PENH_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "YYYY-MM-DD" of an instant, in the library's timezone — the same key
 *  `dayKey()` produces on the server, so a calendar cell and a timestamp
 *  agree on which day something happened. */
export function phnomPenhDay(iso: string): string | null {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? PHNOM_PENH_DAY.format(d) : null;
}

/** Noon in Phnom Penh on a "YYYY-MM-DD" day — safe to format in any locale
 *  without the date sliding across midnight. */
export function middayOf(day: string): Date {
  return new Date(`${day}T05:00:00Z`);
}

/** A period's average per bucket. Under ten it keeps one decimal, so six
 *  accounts in a month read 0.2 a day and not 0. */
export function averageOf(total: number, buckets: number, nf: Intl.NumberFormat): string {
  const mean = buckets > 0 ? total / buckets : 0;
  return nf.format(mean < 10 ? Math.round(mean * 10) / 10 : Math.round(mean));
}
