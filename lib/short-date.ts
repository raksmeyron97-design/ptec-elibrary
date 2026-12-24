// "11 Nov 2014" / "11 វិច្ឆិកា 2014", for dates a CLIENT component formats.
// Chrome ships no Khmer locale data, so Intl in the browser answers a Khmer
// page in English; on the server Intl is complete and needs none of this.

export const KHMER_MONTHS = ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"];

/** `utc` for a calendar date ("2014-11-11"), so no time zone moves it a day. */
export function shortDate(value: Date, locale: string, utc = false): string {
  if (locale !== "km") {
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", ...(utc && { timeZone: "UTC" }) }).format(value);
  }
  const [day, month, year] = utc
    ? [value.getUTCDate(), value.getUTCMonth(), value.getUTCFullYear()]
    : [value.getDate(), value.getMonth(), value.getFullYear()];
  return `${day} ${KHMER_MONTHS[month]} ${year}`;
}
