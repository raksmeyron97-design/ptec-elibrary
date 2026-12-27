// lib/catalogs/display-title.ts
//
// A catalogue title as a PAGE shows it. Pure.
//
// PMB and Koha records carry ISBD punctuation — a space BEFORE the colon that
// separates a subtitle ("Teacher Noticing : Bridging and Broadening…"), and
// the same for the parallel-title semicolon. That spacing is a cataloguing
// convention, not English typography, and it reached <title>, the H1 and the
// JSON-LD name verbatim (docs/seo/AUDIT-VERIFICATION.md F9).
//
// DISPLAY ONLY. The stored title is untouched: the Koha write path compares
// the form, the row and Koha field by field (lib/koha/catalog-writes.ts), so a
// normalised title reaching the admin form would be saved back and read as a
// change. Names are deliberately NOT re-ordered here — "Schack Edna O." has no
// comma to go by, and Khmer names are family-name first, so inversion is a
// librarian's decision (docs/seo/name-cleanup.csv).

export function catalogDisplayTitle(title: string | null | undefined): string {
  return (title ?? "")
    .replace(/\s+([:;])(?=\s)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Titles up to this length are one line or two at full size; they are never split. */
const SPLIT_FROM = 50;

/**
 * A long title as a heading and a smaller subtitle: 65 of 162 sampled records
 * run past 40 characters and the longest to 169 (2026-12-27), which filled a
 * phone's screen at heading size. Split at the first ": " or " - "; every word
 * is kept, and a title with no such mark stays whole.
 */
export function splitDisplayTitle(displayTitle: string): { main: string; subtitle: string | null } {
  const mark = displayTitle.length > SPLIT_FROM ? displayTitle.match(/:\s+| [-–—=] /) : null;
  const main = mark ? displayTitle.slice(0, mark.index).trim() : "";
  const subtitle = mark ? displayTitle.slice(mark.index! + mark[0].length).trim() : "";
  return main && subtitle ? { main, subtitle } : { main: displayTitle, subtitle: null };
}
