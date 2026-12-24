// Pure display helpers for the thesis record page — server- and client-safe,
// and kept out of the "use client" components so a server component can call
// them (a function exported from a client module is a client reference there).

import type { ContentsEntry } from "@/lib/theses/contents";

const KHMER_DIGITS = "០១២៣៤៥៦៧៨៩";

/**
 * Digits in the PAGE's numerals, whatever the stored string used. A contents
 * page typed from a Khmer thesis stores "៣"; the English page printed
 * "p. ៣", which an English reader cannot read. Only digits change — a roman
 * numeral or a section number's dots stay as printed.
 */
export function localizeDigits(value: string, locale: string): string {
  return locale === "km"
    ? value.replace(/[0-9]/g, (d) => KHMER_DIGITS[Number(d)])
    : value.replace(/[០-៩]/g, (d) => String(KHMER_DIGITS.indexOf(d)));
}

/** A count for a message, in the page's numerals. English keeps the number: its messages choose a plural by it. */
export function localizeCount(value: number, locale: string): number | string {
  return locale === "km" ? localizeDigits(String(value), locale) : value;
}

/**
 * "Cohort 12". The admin form stores a cohort as its number; older rows carry
 * a label that already says so ("Cohort 2023"), which must not become
 * "Cohort Cohort 2023".
 */
export function cohortLabel(stored: unknown, locale: string, numbered: (number: string) => string): string | null {
  const raw = stored == null ? "" : String(stored).trim();
  if (!raw) return null;
  return /^[0-9\u17E0-\u17E9]+$/.test(raw) ? numbered(localizeDigits(raw, locale)) : raw;
}

/**
 * A contents entry of a collected volume reads "Report title — FAMILY Given,
 * FAMILY Given". Split there so the title and its authors can be set apart.
 * Only a tail that looks like PTEC's own name style (an upper-case family name
 * before a given name) is treated as authors; "Chapter 1 — Introduction"
 * stays one label.
 */
export function splitContentsLabel(label: string): { title: string; authors: string | null } {
  const at = label.lastIndexOf(" — ");
  if (at <= 0) return { title: label, authors: null };
  const tail = label.slice(at + 3).trim();
  if (!/\b[A-Z]{2,}\s+[A-Z][a-z]/.test(tail)) return { title: label, authors: null };
  return { title: label.slice(0, at).trim(), authors: tail };
}

/** "reports" when every top-level entry carries its own authors (a volume of
 *  collected reports), otherwise the neutral "entries". */
export function contentsKind(entries: readonly ContentsEntry[]): "reports" | "entries" {
  const top = entries.filter((e) => e.level === 1);
  return top.length > 0 && top.every((e) => splitContentsLabel(e.label).authors) ? "reports" : "entries";
}
